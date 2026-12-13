import bcrypt from "bcryptjs";
import { GUEST_BCRYPT_ROUNDS, guestPassword } from "./guest-password";

describe("guestPassword", () => {
  it("hashes a fresh random password cheaply, and the hash verifies", async () => {
    const a = await guestPassword();
    const b = await guestPassword();

    expect(a.password).not.toBe(b.password);
    expect(bcrypt.getRounds(a.passwordHash)).toBe(GUEST_BCRYPT_ROUNDS);
    await expect(bcrypt.compare(a.password, a.passwordHash)).resolves.toBe(true);
  });
});
