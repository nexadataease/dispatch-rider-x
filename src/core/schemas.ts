import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { SchemaTypes, Types } from 'mongoose';

export const VEHICLES = ['rider', 'car', 'truck'];
export const FLOW = ['assigned', 'arrived_pickup', 'picked_up', 'in_transit', 'arrived_dropoff', 'delivered'];

@Schema({ timestamps: true })
export class User {
  @Prop({ type: String, required: true }) name: string;
  @Prop({ type: String, required: true, unique: true, lowercase: true }) email: string;
  @Prop({ type: String, required: true }) phone: string;
  @Prop({ type: String, required: true, select: false }) password: string;
  @Prop({ type: String, enum: ['customer', 'driver', 'admin'], default: 'customer' }) role: string;
  @Prop({ type: String, enum: VEHICLES }) vehicleType?: string;
  @Prop({ type: String }) plateNumber?: string;
  @Prop({ type: Boolean, default: false }) approved: boolean;
  @Prop({ type: Boolean, default: false }) blocked: boolean;
  @Prop({ type: Boolean, default: false }) online: boolean;
  @Prop({ type: Object }) location?: { type: 'Point'; coordinates: number[] };
  @Prop({ type: SchemaTypes.ObjectId, default: null }) activeOrder: Types.ObjectId;
  @Prop({ type: String }) fcmToken?: string;
}
export const UserSchema = SchemaFactory.createForClass(User);
UserSchema.index({ location: '2dsphere' });

@Schema({ timestamps: true })
export class Order {
  @Prop({ type: SchemaTypes.ObjectId, required: true, index: true }) customer: Types.ObjectId;
  @Prop({ type: SchemaTypes.ObjectId, index: true }) driver?: Types.ObjectId;
  @Prop({ type: String, enum: VEHICLES }) vehicleType: string;
  @Prop({ type: String }) packageDescription: string;
  @Prop({ type: String }) recipientPhone: string;
  @Prop({ type: Object }) pickup: { address: string; lat: number; lng: number };
  @Prop({ type: Object }) dropoff: { address: string; lat: number; lng: number };
  @Prop({ type: Number }) distanceKm: number;
  @Prop({ type: String }) polyline: string;
  @Prop({ type: Number }) price: number;
  @Prop({ type: String, default: 'pending_payment' }) status: string;
  @Prop({ type: Boolean, default: false }) paid: boolean;
  @Prop({ type: String }) trackingKey: string;
  @Prop({ type: String, select: false }) deliveryCode: string;
  @Prop({ type: Number, default: 0 }) codeAttempts: number;
  @Prop({ type: Array, default: [] }) history: { status: string; at: Date }[];
}
export const OrderSchema = SchemaFactory.createForClass(Order);
