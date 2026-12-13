import { randomUUID } from "node:crypto";
import bcrypt from "bcryptjs";

// Anonymous quiz guests get a random throwaway password that nobody ever
// sees or types (122 random bits), so a slow hash protects nothing. At the
// usual cost 12 each guest costs ~0.25 s of CPU to hash (and again to sign
// in on the web), and a room of 50 joining at once queued for 12 s+ in the
// 10x5 load test. Real accounts keep cost 12.
export const GUEST_BCRYPT_ROUNDS = 4;

export async function guestPassword(): Promise<{
  password: string;
  passwordHash: string;
}> {
  const password = randomUUID();
  const passwordHash = await bcrypt.hash(password, GUEST_BCRYPT_ROUNDS);
  return { password, passwordHash };
}
