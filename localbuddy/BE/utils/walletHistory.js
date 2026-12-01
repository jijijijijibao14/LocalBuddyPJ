function transactionHistoryFilter(user) {
  const withdrawalTypes = [
    "Withdrawal",
    "WithdrawalReserved",
    "WithdrawalCompleted",
    "WithdrawalReleased",
  ];
  if (user.role === "traveler") {
    return {
      user: user._id,
      walletOwner: { $in: ["User", null] },
      type: { $in: ["TopUp", ...withdrawalTypes, "Booking", "Refund"] },
    };
  }
  if (user.role === "local") {
    return {
      user: user._id,
      walletOwner: { $in: ["User", null] },
      type: { $in: ["TopUp", ...withdrawalTypes, "Earning"] },
    };
  }
  if (user.role === "admin") {
    return {
      $or: [
        { walletOwner: "System", type: { $in: ["Escrow", "Earning"] } },
        { walletOwner: "Admin", type: "Commission" },
        { walletOwner: "Admin", type: { $in: withdrawalTypes } },
      ],
    };
  }
  throw new Error("Vai trò không được hỗ trợ cho lịch sử ví.");
}

module.exports = { transactionHistoryFilter };
