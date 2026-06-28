import { z } from "zod";

const toPositiveInt = (value, fallback) => {
  const parsed = Number.parseInt(String(value ?? ""), 10);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
};

export const landPredictionSchema = z
  .object({
    District: z.string().default("Kurunegala"),
    village: z.string().min(1),
    Perches: z.number().positive(),
    Road_Access: z.enum(["Yes", "No"]),
    Electricity: z.enum(["Available", "Not Available"]),
    Water: z.enum(["Available", "Not Available"]),
    Distance_To_Town_km: z.number().min(0),
    Land_Type: z.enum(["Agricultural", "Commercial", "Mixed", "Residential"]),
    trees: z.string().min(1),
    school_distance_km: z.number().min(0),
    supermart_distance_km: z.number().min(0),
    deed: z.enum([
      "Clear Deed",
      "Freehold Deed",
      "Grant Deed",
      "Leasehold Deed",
      "Permit Land",
      "Transfer Deed",
    ]),
    record_origin: z.enum(["Generated", "Original"]).default("Original"),
    land_size_category: z.enum(["Large", "Medium", "Small"]),
    town_access_category: z.enum(["Far", "Moderate", "Near"]),
    school_access_category: z.enum(["Moderate", "Near"]),
    supermart_access_category: z.enum(["Far", "Moderate", "Near"]),
    infrastructure_score: z.number().int().min(0).max(3),
    listing_quality_score: z.number().int().min(0).max(120),
  })
  .strict();

export const parsePagination = (query) => {
  const page = toPositiveInt(query.page, 1);
  const limit = Math.min(toPositiveInt(query.limit, 20), 100);
  return {
    page,
    limit,
    skip: (page - 1) * limit,
  };
};
