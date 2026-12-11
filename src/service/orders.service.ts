import { BadGatewayException, BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { randomInt, randomUUID } from 'crypto';
import { Model } from 'mongoose';
import { CreateOrderDto, PointDto, StatusDto } from '../dto/dto';
import { FirebaseService } from './firebase.service';
import { FLOW, Order, User } from '../core/schemas';

const RATES = { rider: [500, 150], car: [1500, 300], truck: [8000, 800] }; // [base, per km] in NGN

@Injectable()
export class OrdersService {
  constructor(
    @InjectModel(Order.name) public orders: Model<Order>,
    @InjectModel(User.name) public users: Model<User>,
    private firebase: FirebaseService,
  ) {}

  private async route(a: PointDto, b: PointDto) {
    const point = (p: PointDto) => ({ location: { latLng: { latitude: p.lat, longitude: p.lng } } });
    const res = await fetch('https://routes.googleapis.com/directions/v2:computeRoutes', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': process.env.GOOGLE_MAPS_API_KEY,
        'X-Goog-FieldMask': 'routes.distanceMeters,routes.polyline.encodedPolyline',
      },
      body: JSON.stringify({ origin: point(a), destination: point(b), travelMode: 'DRIVE' }),
    });
    const route = (await res.json() as any).routes?.[0];
    if (!route) throw new BadGatewayException('Could not calculate route');
    return { km: (route.distanceMeters ?? 0) / 1000, polyline: route.polyline.encodedPolyline };
  }

  async create(customer: any, dto: CreateOrderDto) {
    const { km, polyline } = await this.route(dto.pickup, dto.dropoff);
    const [base, perKm] = RATES[dto.vehicleType];
    const deliveryCode = String(randomInt(100000, 1000000));
    return this.orders.create({
      ...dto, customer: customer._id, distanceKm: km, polyline, deliveryCode,
      price: Math.ceil(base + perKm * km), trackingKey: randomUUID(),
    });
  }

  private async paystack(path: string, body?: object) {
    const res = await fetch(`https://api.paystack.co${path}`, {
      method: body ? 'POST' : 'GET',
      headers: { Authorization: `Bearer ${process.env.PAYSTACK_SECRET_KEY}`, 'Content-Type': 'application/json' },
      body: body && JSON.stringify(body),
    });
    const json = await res.json() as any;
    if (!json.status) throw new BadGatewayException(json.message);
    return json.data;
  }

  async pay(user: any, id: string) {
    const order = await this.orders.findOne({ _id: id, customer: user._id, status: 'pending_payment' });
    if (!order) throw new NotFoundException();
    return this.paystack('/transaction/initialize', {
      email: user.email, amount: order.price * 100, reference: `ORD-${order._id}-${Date.now()}`,
      callback_url: process.env.PAYSTACK_CALLBACK_URL,
    });
  }

  async confirm(reference: string) {
    if (!/^ORD-[a-f0-9]{24}-\d+$/.test(reference)) return { paid: false };
    const tx = await this.paystack(`/transaction/verify/${reference}`);
    const id = reference.split('-')[1];
    const order = await this.orders.findById(id);
    if (!order || tx.status !== 'success' || tx.currency !== 'NGN' || tx.amount !== order.price * 100) return { paid: false };

    // atomic, so webhook retries do not repeat this
    const updated = await this.orders.findOneAndUpdate(
      { _id: id, status: 'pending_payment' },
      { paid: true, status: 'searching', $push: { history: { status: 'searching', at: new Date() } } },
      { new: true },
    );
    if (updated) {
      await this.firebase.track(updated.trackingKey, { status: 'searching' });
      const nearby = await this.users.find({
        role: 'driver', approved: true, blocked: false, online: true, activeOrder: null, vehicleType: updated.vehicleType,
        location: { $near: { $geometry: { type: 'Point', coordinates: [updated.pickup.lng, updated.pickup.lat] }, $maxDistance: 10000 } },
      }).limit(20);
      await this.firebase.push(nearby.map((d) => d.fcmToken), 'New delivery nearby', updated.pickup.address, id);
    }
    return { paid: true };
  }

  async assign(orderId: string, driverId: string) {
    const target = await this.orders.findById(orderId);
    if (!target) throw new NotFoundException();
    const driver = await this.users.findOneAndUpdate(
      { _id: driverId, role: 'driver', approved: true, blocked: false, activeOrder: null, vehicleType: target.vehicleType },
      { activeOrder: target._id },
    );
    if (!driver) throw new BadRequestException('Driver unavailable or wrong vehicle');
    const order = await this.orders.findOneAndUpdate(
      { _id: orderId, status: 'searching' },
      { driver: driver._id, status: 'assigned', $push: { history: { status: 'assigned', at: new Date() } } },
      { new: true },
    );
    if (!order) {
      await this.users.updateOne({ _id: driverId }, { activeOrder: null });
      throw new BadRequestException('Order no longer available');
    }
    await this.notify(order, `${driver.name} (${driver.plateNumber ?? driver.vehicleType}) is coming`);
    await this.firebase.push([driver.fcmToken], 'Job assigned', order.pickup.address, orderId);
    return order;
  }

  async updateStatus(driver: any, id: string, dto: StatusDto) {
    const order = await this.orders.findOne({ _id: id, driver: driver._id }).select('+deliveryCode');
    if (!order) throw new NotFoundException();
    if (FLOW.indexOf(order.status) < 0 || FLOW.indexOf(dto.status) !== FLOW.indexOf(order.status) + 1)
      throw new BadRequestException(`Cannot move from ${order.status} to ${dto.status}`);

    if (dto.status === 'delivered') {
      const attempt = await this.orders.findOneAndUpdate({ _id: id, codeAttempts: { $lt: 5 } }, { $inc: { codeAttempts: 1 } });
      if (!attempt) throw new BadRequestException('Too many attempts, contact admin');
      if (dto.deliveryCode !== order.deliveryCode) throw new BadRequestException('Wrong delivery code');
    }
    const updated = await this.orders.findOneAndUpdate(
      { _id: id, status: order.status },
      { status: dto.status, $push: { history: { status: dto.status, at: new Date() } } },
      { new: true },
    );
    if (!updated) throw new BadRequestException('Order changed, refresh');
    if (dto.status === 'delivered') await this.users.updateOne({ _id: driver._id }, { activeOrder: null });
    await this.notify(updated, `Your package is now: ${dto.status.replace('_', ' ')}`);
    return updated;
  }

  async cancel(filter: object) {
    const order = await this.orders.findOneAndUpdate(filter, { status: 'cancelled' }, { new: true });
    if (!order) throw new BadRequestException('Cannot cancel this order');
    await this.users.updateOne({ activeOrder: order._id }, { activeOrder: null });
    await this.notify(order, 'Order cancelled');
    return order;
  }

  async location(driver: any, { lat, lng }: PointDto) {
    await this.users.updateOne({ _id: driver._id }, { location: { type: 'Point', coordinates: [lng, lat] } });
    if (driver.activeOrder) {
      const order = await this.orders.findById(driver.activeOrder);
      if (order) await this.firebase.track(order.trackingKey, { lat, lng, status: order.status });
    }
    return { ok: true };
  }

  private async notify(order: any, message: string) {
    await this.firebase.track(order.trackingKey, { status: order.status });
    const customer = await this.users.findById(order.customer);
    await this.firebase.push([customer?.fcmToken], 'Delivery update', message, String(order._id));
  }
}
