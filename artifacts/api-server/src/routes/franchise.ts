import { Router, type IRouter } from "express";
import { SubmitFranchiseInquiryBody } from "@workspace/api-zod";
import { FranchiseDeliveryError, sendFranchiseEmail } from "../lib/franchise-email";

const router: IRouter = Router();
const attempts = new Map<string, { count: number; expires: number }>();
const successMessage = "Thank you for your interest, We will review and contact you shortly.";

router.post("/franchise-inquiries", async (req, res): Promise<void> => {
  res.set("Cache-Control", "no-store");
  if (!req.is("application/json")) {
    res.status(400).json({ error: "Send the inquiry as JSON." });
    return;
  }
  const parsed = SubmitFranchiseInquiryBody.strict().safeParse(req.body);
  if (!parsed.success || !parsed.data.firstName.trim() || !parsed.data.lastName.trim() || !parsed.data.location.trim()) {
    res.status(400).json({ error: "Please check your details and try again." });
    return;
  }

  const now = Date.now();
  for (const [key, attempt] of attempts) {
    if (attempt.expires <= now) attempts.delete(key);
  }
  const key = req.ip || "unknown";
  const previous = attempts.get(key);
  if ((previous && previous.count >= 5) || (!previous && attempts.size >= 1_000)) {
    res.status(429).json({ error: "Please wait before submitting another inquiry." });
    return;
  }
  attempts.set(key, { count: (previous?.count ?? 0) + 1, expires: previous?.expires ?? now + 60_000 });

  if (parsed.data.website?.trim()) {
    res.json({ message: successMessage });
    return;
  }

  try {
    const deliveryId = await sendFranchiseEmail(parsed.data);
    req.log.info({ provider: "resend", deliveryId }, "Franchise inquiry accepted for email delivery");
    res.json({ message: successMessage });
  } catch (error) {
    req.log.error({
      provider: "resend",
      status: error instanceof FranchiseDeliveryError ? error.status : undefined,
      code: error instanceof FranchiseDeliveryError ? error.code : "request_failed",
    }, "Franchise inquiry email was not accepted");
    res.status(503).json({
      error: "We could not send your inquiry. Please call 033 338 4417 while we resolve email delivery.",
    });
  }
});

export default router;
