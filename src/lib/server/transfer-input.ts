import "server-only";
import { z } from "zod";

export const SettingsInput = z.object({
  title: z.string().trim().min(1).max(100),
  message: z.string().trim().max(4000).nullable().optional(),
  recipient_name: z.string().trim().max(80).nullable().optional(),
  price_stars: z.number().int().min(1).max(100000).nullable().optional(),
  password: z.string().min(4).max(100).nullable().optional(),
  expires_in_days: z.number().int().min(1).max(365).nullable().optional(),
  require_approval: z.boolean().optional(),
  download_before_payment: z.boolean().optional(),
});

export const Parts = z.array(z.object({ PartNumber: z.number().int().min(1).max(10000), ETag: z.string().min(1).max(200) })).max(10000);
