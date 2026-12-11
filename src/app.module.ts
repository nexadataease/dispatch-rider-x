import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { MongooseModule } from '@nestjs/mongoose';
import { AuthGuard } from './auth/auth';
import { AdminController, AuthController, DriverController, OrdersController, PaymentsController } from './controller/controllers';
import { FirebaseService } from './service/firebase.service';
import { OrdersService } from './service/orders.service';
import { Order, OrderSchema, User, UserSchema } from './core/schemas';

@Module({
  imports: [
    MongooseModule.forRootAsync({ useFactory: () => ({ uri: process.env.MONGODB_URI, maxPoolSize: 5 }) }),
    MongooseModule.forFeature([{ name: User.name, schema: UserSchema }, { name: Order.name, schema: OrderSchema }]),
    JwtModule.registerAsync({ useFactory: () => ({ secret: process.env.JWT_SECRET, signOptions: { expiresIn: '7d' } }) }),
  ],
  controllers: [AuthController, OrdersController, DriverController, PaymentsController, AdminController],
  providers: [OrdersService, FirebaseService, AuthGuard],
})
export class AppModule {}
