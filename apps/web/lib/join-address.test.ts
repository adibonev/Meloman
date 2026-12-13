import { getTypedJoinAddress } from "./join-address";

describe("getTypedJoinAddress", () => {
  it("drops the protocol and points at the /play code entry", () => {
    expect(getTypedJoinAddress("https://meloman-web.vercel.app")).toBe(
      "meloman-web.vercel.app/play"
    );
  });

  it("keeps the port in local dev", () => {
    expect(getTypedJoinAddress("http://localhost:3101")).toBe(
      "localhost:3101/play"
    );
  });

  it("keeps www when the site is served from it", () => {
    expect(getTypedJoinAddress("https://www.example.com")).toBe(
      "www.example.com/play"
    );
  });
});
