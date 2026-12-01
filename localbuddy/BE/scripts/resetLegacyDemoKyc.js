require("dotenv").config();
const connectDB = require("../config/db");
const User = require("../models/User");
const BuddyProfile = require("../models/BuddyProfile");
const KycVerification = require("../models/KycVerification");

async function main() {
  if (process.env.CONFIRM_RESET_LEGACY_DEMO_KYC !== "true") {
    throw new Error(
      "Set CONFIRM_RESET_LEGACY_DEMO_KYC=true after backing up MongoDB to run this one-time migration.",
    );
  }

  await connectDB();

  const providerVerifiedUserIds = await KycVerification.distinct("user", {
    status: "verified",
    sandbox: false,
  });
  const legacyUsers = await User.find({
    kycStatus: "Verified",
    _id: { $nin: providerVerifiedUserIds },
  }).select("_id role");
  const userIds = legacyUsers.map((user) => user._id);

  if (!userIds.length) {
    console.log("No legacy demo-verified accounts found.");
    process.exit(0);
  }

  const userResult = await User.updateMany(
    { _id: { $in: userIds }, kycStatus: "Verified" },
    { $set: { kycStatus: "Not Started" } },
  );
  const localIds = legacyUsers
    .filter((user) => user.role === "local")
    .map((user) => user._id);
  const buddyResult = localIds.length
    ? await BuddyProfile.updateMany(
        { user: { $in: localIds } },
        { $set: { verified: false } },
      )
    : { modifiedCount: 0 };

  console.log("Legacy demo KYC reset completed:", {
    usersReset: userResult.modifiedCount,
    localProfilesUnverified: buddyResult.modifiedCount,
  });
  process.exit(0);
}

main().catch((error) => {
  console.error("Legacy demo KYC reset failed:", error.message);
  process.exit(1);
});
