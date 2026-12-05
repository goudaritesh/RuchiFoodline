import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import { db } from './firebase';

export interface FirestoreUserProfile {
  uid: string;
  email: string;
  fullName: string;
  phone?: string;
  role: 'CUSTOMER' | 'DISTRIBUTOR' | 'INVENTORY_MANAGER' | 'ADMIN';
  createdAt?: unknown;
  updatedAt?: unknown;
}

/**
 * Create or update the user's Firestore profile strictly conforming to
 * firestore.rules (owner-only read/write, immutable uid/role/createdAt on update).
 */
export async function upsertFirebaseUserProfile(input: {
  uid: string;
  email: string;
  fullName: string;
  phone?: string;
}): Promise<FirestoreUserProfile> {
  const ref = doc(db, 'users', input.uid);
  const existing = await getDoc(ref);

  const safeName = (input.fullName || input.email.split('@')[0] || 'Customer').slice(0, 120);
  const basePayload: Record<string, unknown> = {
    uid: input.uid,
    email: input.email.slice(0, 160),
    fullName: safeName,
    updatedAt: serverTimestamp(),
  };
  if (input.phone && input.phone.trim()) {
    basePayload.phone = input.phone.trim().slice(0, 24);
  }

  if (!existing.exists()) {
    await setDoc(ref, {
      ...basePayload,
      role: 'CUSTOMER',
      createdAt: serverTimestamp(),
    });
    return {
      uid: input.uid,
      email: input.email,
      fullName: safeName,
      phone: input.phone,
      role: 'CUSTOMER',
    };
  }

  const prev = existing.data() as FirestoreUserProfile;
  await setDoc(
    ref,
    {
      ...basePayload,
      role: prev.role || 'CUSTOMER',
      createdAt: prev.createdAt || serverTimestamp(),
    },
    { merge: true },
  );

  return {
    uid: input.uid,
    email: input.email,
    fullName: safeName,
    phone: input.phone ?? prev.phone,
    role: prev.role || 'CUSTOMER',
  };
}

export async function getFirebaseUserProfile(uid: string): Promise<FirestoreUserProfile | null> {
  const snap = await getDoc(doc(db, 'users', uid));
  return snap.exists() ? (snap.data() as FirestoreUserProfile) : null;
}

export async function recordOrderInFirestore(input: {
  uid: string;
  orderId: string;
  orderNumber: string;
  itemsCount: number;
  itemSlugs: string[];
  subtotal: number;
  discountAmount: number;
  totalAmount: number;
}) {
  const ref = doc(db, 'orders', input.orderId);
  await setDoc(ref, {
    uid: input.uid,
    orderNumber: input.orderNumber.slice(0, 60),
    itemsCount: Math.max(1, Math.min(200, Math.round(input.itemsCount))),
    itemSlugs: input.itemSlugs.slice(0, 50),
    subtotal: Math.max(0, Number(input.subtotal) || 0),
    discountAmount: Math.max(0, Number(input.discountAmount) || 0),
    totalAmount: Math.max(0, Number(input.totalAmount) || 0),
    status: 'PAYMENT_PENDING',
    paymentStatus: 'PENDING',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
}

export async function listMyFirestoreOrders(uid: string) {
  const q = query(
    collection(db, 'orders'),
    where('uid', '==', uid),
    orderBy('createdAt', 'desc'),
    limit(25),
  );
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

export async function saveAiChatToFirestore(input: {
  uid: string;
  chatId: string;
  title: string;
  lastMessage: string;
  messageCount: number;
}) {
  const ref = doc(db, 'ai_chats', input.chatId);
  const existing = await getDoc(ref);
  const payload = {
    uid: input.uid,
    title: input.title.slice(0, 160),
    lastMessage: input.lastMessage.slice(0, 2000),
    messageCount: Math.max(1, Math.min(500, Math.round(input.messageCount))),
    createdAt: existing.exists() ? existing.data().createdAt : serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  await setDoc(ref, payload);
}
