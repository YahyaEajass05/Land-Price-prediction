import mongoose from "mongoose";

import { config, validateConfig } from "../config.js";
import { User } from "../models/User.js";

const adminSeed = {
  name: process.env.ADMIN_SEED_NAME ?? "System Administrator",
  email: (process.env.ADMIN_SEED_EMAIL ?? "admin@landprice.local").toLowerCase(),
  password: process.env.ADMIN_SEED_PASSWORD ?? "Admin@123456",
  phone: process.env.ADMIN_SEED_PHONE ?? "+94 77 000 0000",
  location: process.env.ADMIN_SEED_LOCATION ?? "Kurunegala",
};

const seedAdmin = async () => {
  validateConfig();
  await mongoose.connect(config.mongoUri);

  const existingUser = await User.findOne({ email: adminSeed.email }).select("+password");
  if (existingUser) {
    existingUser.name = adminSeed.name;
    existingUser.password = adminSeed.password;
    existingUser.phone = adminSeed.phone;
    existingUser.location = adminSeed.location;
    existingUser.role = "admin";
    existingUser.status = "active";
    await existingUser.save();

    return {
      created: false,
      email: existingUser.email,
      role: existingUser.role,
      status: existingUser.status,
    };
  }

  const user = await User.create({
    ...adminSeed,
    role: "admin",
    status: "active",
  });

  return {
    created: true,
    email: user.email,
    role: user.role,
    status: user.status,
  };
};

try {
  const result = await seedAdmin();
  console.log(
    `${result.created ? "Created" : "Updated"} admin user ${result.email} (${result.role}, ${result.status}).`,
  );
} catch (error) {
  console.error(error instanceof Error ? error.message : "Admin seed failed.");
  process.exitCode = 1;
} finally {
  await mongoose.disconnect().catch(() => undefined);
}
