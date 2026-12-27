import { requireEnv } from "@ics/db";
import { SAMPLE_PASSWORD, seedDatabase } from "./seed-data.ts";

if (process.env.NODE_ENV === "production") throw new Error("The sample data is for local use only.");
const made = await seedDatabase(requireEnv("MIGRATE_DATABASE_URL"));
console.log(made ? `Sample data added. Everyone's password is ${SAMPLE_PASSWORD}` : "The sample data is already there.");
