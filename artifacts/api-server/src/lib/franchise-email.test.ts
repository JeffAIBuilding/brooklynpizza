import assert from "node:assert/strict";
import { test } from "node:test";
import { FranchiseDeliveryError, sendFranchiseEmail } from "./franchise-email";

const inquiry = {
  firstName: "Website",
  lastName: "Test",
  email: "applicant@example.com",
  capital: "0–500k" as const,
  location: "Iloilo",
  website: "",
};

test("preview sends through the managed Resend connection with a fixed recipient", async () => {
  const id = await sendFranchiseEmail(inquiry, {
    proxy: async (connector, path, options) => {
      assert.equal(connector, "resend");
      assert.equal(path, "/emails");
      const payload = JSON.parse(String(options?.body));
      assert.deepEqual(payload.to, ["jefflago@hotmail.com"]);
      assert.equal(payload.reply_to, inquiry.email);
      for (const value of ["Website Test", inquiry.email, inquiry.capital, inquiry.location]) {
        assert.ok(payload.text.includes(value));
      }
      return Response.json({ id: "preview-test-id" });
    },
  });
  assert.equal(id, "preview-test-id");
});

test("preview preserves the provider status and code without logging inquiry contents", async () => {
  await assert.rejects(
    sendFranchiseEmail(inquiry, {
      proxy: async () => Response.json({ name: "validation_error" }, { status: 403 }),
    }),
    (error: unknown) => error instanceof FranchiseDeliveryError &&
      error.status === 403 && error.code === "validation_error",
  );
});

test("preview refuses success when Resend does not return a message ID", async () => {
  await assert.rejects(
    sendFranchiseEmail(inquiry, { proxy: async () => Response.json({}) }),
    FranchiseDeliveryError,
  );
});
