import { z } from "zod";

export const DietPreferenceSchema = z.enum(["veg", "nonveg", "jain", "eggetarian"]);
export type DietPreferenceValue = z.infer<typeof DietPreferenceSchema>;

export const DishVegTypeSchema = z.enum(["veg", "egg", "nonveg"]);
export type DishVegTypeValue = z.infer<typeof DishVegTypeSchema>;

export const SignupSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().email().max(120),
  password: z.string().min(8).max(128),
  diet: DietPreferenceSchema.default("veg"),
  allergens: z.array(z.string().trim().min(1).max(40)).max(20).default([]),
  city: z.string().trim().min(2).max(60).default("Bengaluru"),
  defaultBudget: z.number().int().min(50).max(50000).default(500),
});

export const LoginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1),
});

export const EvalTokenSchema = z.object({
  diet: DietPreferenceSchema,
  allergens: z.array(z.string().trim().min(1).max(40)).default([]),
  city: z.string().trim().min(2).max(60),
  budget: z.number().finite().positive().max(100000),
});

export const UpdateProfileSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  diet: DietPreferenceSchema.optional(),
  allergens: z.array(z.string().trim().min(1).max(40)).max(20).optional(),
  city: z.string().trim().min(2).max(60).optional(),
  defaultBudget: z.number().int().min(50).max(50000).optional(),
  maxSpiceLevel: z.number().int().min(0).max(5).nullable().optional(),
  preferredCuisines: z.array(z.string().trim().min(1).max(40)).max(10).optional(),
});

export const AddressCreateSchema = z.object({
  label: z.string().trim().min(1).max(40).default("Home"),
  line1: z.string().trim().min(3).max(200),
  area: z.string().trim().max(80).optional(),
  city: z.string().trim().min(2).max(60),
  pincode: z.string().trim().max(12).optional(),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
  isDefault: z.boolean().optional(),
});

export const AddressUpdateSchema = AddressCreateSchema.partial();

export const RestaurantQuerySchema = z.object({
  city: z.string().trim().optional(),
  cuisine: z.string().trim().optional(),
  query: z.string().trim().optional(),
  vegOnly: z.coerce.boolean().optional(),
  diet: DietPreferenceSchema.optional(),
  minPriceBand: z.coerce.number().int().min(1).max(4).optional(),
  maxPriceBand: z.coerce.number().int().min(1).max(4).optional(),
  maxBudget: z.coerce.number().positive().optional(),
  minRating: z.coerce.number().min(0).max(5).optional(),
  maxEta: z.coerce.number().int().positive().max(240).optional(),
  openOnly: z.coerce.boolean().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const DishQuerySchema = z.object({
  restaurantId: z.string().trim().optional(),
  city: z.string().trim().optional(),
  query: z.string().trim().optional(),
  diet: DietPreferenceSchema.optional(),
  vegType: DishVegTypeSchema.optional(),
  jainFriendly: z.coerce.boolean().optional(),
  excludeAllergens: z.string().trim().optional(),
  minSpice: z.coerce.number().int().min(0).max(5).optional(),
  maxSpice: z.coerce.number().int().min(0).max(5).optional(),
  minPrice: z.coerce.number().int().min(0).optional(),
  maxPrice: z.coerce.number().int().min(0).optional(),
  openOnly: z.coerce.boolean().optional(),
  enforceProfileSafety: z.coerce.boolean().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});

export const AddCartItemSchema = z.object({
  dishId: z.string().trim().min(1).max(64),
  quantity: z.number().int().min(1).max(50).default(1),
  replaceCartIfDifferentRestaurant: z.boolean().optional(),
  budgetOverride: z.number().finite().positive().max(100000).optional(),
});

export const UpdateCartItemSchema = z.object({
  quantity: z.number().int().min(0).max(50),
  budgetOverride: z.number().finite().positive().max(100000).optional(),
});

export const PreviewOrderSchema = z.object({
  addressId: z.string().trim().optional(),
  budgetOverride: z.number().finite().positive().max(100000).optional(),
  highValueApproved: z.boolean().optional(),
});

export const PlaceOrderSchema = z.object({
  confirmationId: z.string().trim().min(10).max(200),
  highValueApproved: z.boolean().optional(),
});

export const CancelOrderSchema = z.object({
  reason: z.string().trim().max(300).optional(),
});

export const ChatRequestSchema = z.object({
  conversationId: z.string().trim().optional(),
  message: z.string().trim().min(1).max(2000),
  highValueApproved: z.boolean().optional(),
});
