import { db } from './index.ts';
import { users } from './schema.ts';

export async function getOrCreateUser(
  uid: string,
  email: string,
  displayName = ''
) {
  try {
    const result = await db
      .insert(users)
      .values({
        uid,
        email: email || `${uid}@users.voicedesk`,
        displayName,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email: email || `${uid}@users.voicedesk`,
          ...(displayName ? { displayName } : {}),
        },
      })
      .returning();

    return result[0];
  } catch (error) {
    console.error('User sync failed:', error);
    throw new Error('Authentication profile sync failed. Please try again.', {
      cause: error,
    });
  }
}
