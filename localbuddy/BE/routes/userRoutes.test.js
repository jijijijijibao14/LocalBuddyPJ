const test = require("node:test");
const assert = require("node:assert/strict");
const router = require("./userRoutes");

test("registers the Idswyft eKYC initialization and status endpoints", () => {
  const routes = router.stack
    .filter((layer) => layer.route)
    .map((layer) => ({
      path: layer.route.path,
      methods: layer.route.methods,
    }));

  assert.ok(routes.some(({ path, methods }) =>
    path === "/me/kyc/initialize" && methods.post,
  ));
  assert.ok(routes.some(({ path, methods }) =>
    path === "/me/kyc/status" && methods.get,
  ));
});
