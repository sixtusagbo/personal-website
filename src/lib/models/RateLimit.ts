import { Schema, model, models, type Model } from "mongoose";

type RateLimitDoc = { _id: string; count: number; expiresAt: Date };

const rateLimitSchema = new Schema<RateLimitDoc>({
  _id: { type: String, required: true },
  count: { type: Number, required: true },
  // MongoDB removes each counter once its window has passed.
  expiresAt: { type: Date, required: true, expires: 0 },
});

export const RateLimit: Model<RateLimitDoc> =
  models.RateLimit ?? model<RateLimitDoc>("RateLimit", rateLimitSchema);
