/**
 * Load .env from the project root (same file the backend uses).
 * Must be required before any DB or HTTP helpers.
 */
const path = require("path");
const dotenv = require("dotenv");

dotenv.config({ path: path.resolve(__dirname, "../../.env") });
