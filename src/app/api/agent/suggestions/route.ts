import { NextResponse } from "next/server";
import { getOptionalAuth } from "@/lib/auth/session";

/**
 * Bonus: Smart time-of-day food request suggestions tailored to user's diet.
 */
export async function GET(request: Request) {
  const user = await getOptionalAuth(request);
  const hour = new Date().getHours();
  const diet = user?.preference.diet ?? "veg";
  const budget = user?.preference.defaultBudget ?? 400;

  let greeting = "Good evening";
  let meal = "dinner";
  let suggestions: string[] = [];

  if (hour >= 5 && hour < 11) {
    greeting = "Good morning";
    meal = "breakfast";
    suggestions = [
      `Order a light ${diet} breakfast under ₹${Math.min(budget, 250)}`,
      "Hot South Indian dosa arriving in 30 minutes",
      "Healthy breakfast bowl with mild spice",
      "Kuch light aur healthy nashta dikhao",
    ];
  } else if (hour >= 11 && hour < 15) {
    greeting = "Good afternoon";
    meal = "lunch";
    suggestions = [
      `Order something spicy under ₹${Math.min(budget, 350)} that arrives in 30 minutes`,
      diet === "jain" ? "Get me a light Jain lunch" : `Quick ${diet} lunch combo under ₹${budget}`,
      "Show top-rated Biryani places open now",
      "300 ke andar kuch teekha khana batao",
    ];
  } else if (hour >= 15 && hour < 19) {
    greeting = "Good afternoon";
    meal = "evening snack";
    suggestions = [
      `Street food snacks under ₹200`,
      "A dessert under ₹150",
      "Something light and spicy arriving fast",
      "Show my cart",
    ];
  } else {
    greeting = "Good evening";
    meal = "dinner";
    suggestions = [
      `Order something spicy under ₹${Math.min(budget, 350)} that arrives in 30 minutes`,
      diet === "nonveg" ? "Chicken biryani for two" : `North Indian ${diet} dinner under ₹${budget}`,
      "Get me a light healthy dinner",
      "A dessert under ₹150",
    ];
  }

  return NextResponse.json({
    greeting,
    meal,
    diet,
    suggestions,
  });
}
