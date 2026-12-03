import { ReplitConnectors } from "@replit/connectors-sdk";
import type { SubmitFranchiseInquiryBody } from "@workspace/api-zod";

const connectors = new ReplitConnectors();
type Inquiry = ReturnType<typeof SubmitFranchiseInquiryBody.parse>;

export class FranchiseDeliveryError extends Error {
  constructor(public readonly status: number, public readonly code: string) {
    super("Franchise email delivery was not accepted.");
  }
}

export async function sendFranchiseEmail(
  inquiry: Inquiry,
  client: Pick<ReplitConnectors, "proxy"> = connectors,
): Promise<string> {
  const response = await client.proxy("resend", "/emails", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      from: process.env.RESEND_FROM || "Brooklyn Pizza <franchise@brooklynpizza.ph>",
      to: ["jefflago@hotmail.com"],
      reply_to: inquiry.email,
      subject: "Brooklyn Pizza — Franchise inquiry",
      text: [
        "New Brooklyn Pizza franchise inquiry",
        "",
        `Name: ${inquiry.firstName.trim()} ${inquiry.lastName.trim()}`,
        `Email: ${inquiry.email}`,
        `Available capital: ${inquiry.capital}`,
        `Desired shop location: ${inquiry.location.trim()}`,
      ].join("\n"),
    }),
  });

  const result: unknown = await response.json();
  const data = result && typeof result === "object" ? result as Record<string, unknown> : {};
  if (!response.ok || typeof data.id !== "string" || !data.id) {
    throw new FranchiseDeliveryError(
      response.status,
      typeof data.name === "string" ? data.name : "invalid_provider_response",
    );
  }
  return data.id;
}
