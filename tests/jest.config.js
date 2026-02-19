/** @type {import('jest').Config} */
module.exports = {
  testEnvironment: "node",
  testTimeout: 30000,
  verbose: true,
  testMatch: ["**/db/**/*.test.js", "**/api/**/*.test.js"],
};
