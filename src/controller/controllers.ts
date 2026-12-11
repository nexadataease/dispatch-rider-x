import { Body, ConflictException, Controller, Get, Headers, HttpCode, NotFoundException, Param, Patch, Post, Query, Req, UnauthorizedException, UseGuards } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ParseObjectIdPipe } from '@nestjs/mongoose';
import * as bcrypt from 'bcryptjs';
import { createHmac } from 'crypto';
import { AuthGuard, Me, Roles } from '../auth/auth';
import { AssignDto, CreateOrderDto, LoginDto, OnlineDto, PointDto, RegisterDto, StatusDto, TokenDto } from '../dto/dto';
import { OrdersService } from '../service/orders.service';

@Controller('auth')
export class AuthController {
  constructor(private s: OrdersService, private jwt: JwtService) {}

  private session(u: any) {
    return { token: this.jwt.sign({ sub: String(u._id) }), user: { id: u._id, name: u.name, role: u.role } };
  }

  @Post('register') async register(@Body() dto: RegisterDto) {
    if (await this.s.users.exists({ email: dto.email.toLowerCase() })) throw new ConflictException('Email in use');
    return this.session(await this.s.users.create({ ...dto, password: await bcrypt.hash(dto.password, 10) }));
  }

  @Post('login') @HttpCode(200) async login(@Body() dto: LoginDto) {
    const user = await this.s.users.findOne({ email: dto.email.toLowerCase() }).select('+password');
    if (!user || !(await bcrypt.compare(dto.password, user.password))) throw new UnauthorizedException();
    return this.session(user);
  }

  @Patch('fcm-token') @UseGuards(AuthGuard) async token(@Me() me: any, @Body() dto: TokenDto) {
    await this.s.users.updateOne({ _id: me._id }, { ...dto });
    return { ok: true };
  }
}

@Controller('orders')
@UseGuards(AuthGuard)
@Roles('customer')
export class OrdersController {
  constructor(private s: OrdersService) {}

  @Post() create(@Me() me: any, @Body() dto: CreateOrderDto) { return this.s.create(me, dto); }
  @Get() mine(@Me() me: any) { return this.s.orders.find({ customer: me._id }).sort('-createdAt').limit(50); }
  @Get(':id') async one(@Me() me: any, @Param('id', ParseObjectIdPipe) id: string) {
    const order = await this.s.orders.findOne({ _id: id, customer: me._id }).select('+deliveryCode');
    if (!order) throw new NotFoundException();
    return order;
  }
  @Post(':id/pay') pay(@Me() me: any, @Param('id', ParseObjectIdPipe) id: string) { return this.s.pay(me, String(id)); }
  @Patch(':id/cancel') cancel(@Me() me: any, @Param('id', ParseObjectIdPipe) id: string) {
    return this.s.cancel({ _id: id, customer: me._id, status: 'pending_payment' });
  }
}

@Controller('driver')
@UseGuards(AuthGuard)
@Roles('driver')
export class DriverController {
  constructor(private s: OrdersService) {}

  @Patch('online') async online(@Me() me: any, @Body() dto: OnlineDto) {
    await this.s.users.updateOne({ _id: me._id }, { ...dto });
    return dto;
  }
  @Patch('location') location(@Me() me: any, @Body() dto: PointDto) { return this.s.location(me, dto); }
  @Get('jobs') jobs(@Me() me: any) {
    return this.s.orders.find({ status: 'searching', vehicleType: me.vehicleType })
      .select('pickup dropoff distanceKm price packageDescription').limit(30);
  }
  @Get('orders') mine(@Me() me: any) { return this.s.orders.find({ driver: me._id }).sort('-createdAt').limit(50); }
  @Post('orders/:id/accept') accept(@Me() me: any, @Param('id', ParseObjectIdPipe) id: string) {
    return this.s.assign(String(id), String(me._id));
  }
  @Patch('orders/:id/status') status(@Me() me: any, @Param('id', ParseObjectIdPipe) id: string, @Body() dto: StatusDto) {
    return this.s.updateStatus(me, String(id), dto);
  }
}

@Controller('payments')
export class PaymentsController {
  constructor(private s: OrdersService) {}

  @Post('webhook') @HttpCode(200)
  async webhook(@Req() req: any, @Headers('x-paystack-signature') signature: string) {
    const hash = createHmac('sha512', process.env.PAYSTACK_SECRET_KEY).update(req.rawBody).digest('hex');
    if (hash !== signature) throw new UnauthorizedException();
    if (req.body.event === 'charge.success') await this.s.confirm(req.body.data.reference);
    return { received: true };
  }
  @Get('verify') verify(@Query('reference') reference: string) { return this.s.confirm(String(reference)); }
}

@Controller('admin')
@UseGuards(AuthGuard)
@Roles('admin')
export class AdminController {
  constructor(private s: OrdersService) {}

  @Get('stats') async stats() {
    const [users, orders, revenue] = await Promise.all([
      this.s.users.countDocuments(),
      this.s.orders.countDocuments(),
      this.s.orders.aggregate([{ $match: { paid: true, status: { $ne: 'cancelled' } } }, { $group: { _id: null, total: { $sum: '$price' } } }]),
    ]);
    return { users, orders, revenue: revenue[0]?.total ?? 0 };
  }
  @Get('users') users() { return this.s.users.find().sort('-createdAt').limit(100); }
  @Get('orders') orders() { return this.s.orders.find().sort('-createdAt').limit(100); }
  @Patch('drivers/:id/approve') approve(@Param('id', ParseObjectIdPipe) id: string) {
    return this.s.users.findOneAndUpdate({ _id: id, role: 'driver' }, { approved: true }, { new: true });
  }
  @Patch('users/:id/block') block(@Param('id', ParseObjectIdPipe) id: string) {
    return this.s.users.findByIdAndUpdate(id, { blocked: true }, { new: true });
  }
  @Patch('orders/:id/assign') assign(@Param('id', ParseObjectIdPipe) id: string, @Body() dto: AssignDto) {
    return this.s.assign(String(id), dto.driverId);
  }
  @Patch('orders/:id/cancel') cancel(@Param('id', ParseObjectIdPipe) id: string) {
    return this.s.cancel({ _id: id, status: { $nin: ['delivered', 'cancelled'] } });
  }
}
