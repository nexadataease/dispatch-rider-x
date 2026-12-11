import { Injectable } from '@nestjs/common';
import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getDatabase } from 'firebase-admin/database';
import { getMessaging } from 'firebase-admin/messaging';

@Injectable()
export class FirebaseService {
  constructor() {
    if (!getApps().length) initializeApp({
      credential: cert({
        projectId: process.env.FIREBASE_PROJECT_ID,
        clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
        privateKey: process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n'),
      }),
      databaseURL: process.env.FIREBASE_DATABASE_URL,
    });
  }

  track(key: string, data: object) {
    return getDatabase().ref(`tracking/${key}`).update({ ...data, updatedAt: Date.now() });
  }

  async push(tokens: string[], title: string, body: string, orderId: string) {
    const valid = tokens.filter(Boolean).slice(0, 500);
    if (!valid.length) return;
    // a failed notification must never fail the order
    await getMessaging().sendEachForMulticast({ tokens: valid, notification: { title, body }, data: { orderId } }).catch(console.error);
  }
}
