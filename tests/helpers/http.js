/**
 * Axios HTTP client pre-configured to hit the running API.
 * Override API_BASE_URL env var to point at a non-default server.
 *
 * Default: http://localhost:3000
 *
 * Identity helpers:
 *   asAdmin()   – sets x-user-id=1, x-user-role=Admin
 *   asEditor()  – sets x-user-id=2, x-user-role=Editor
 *   asApprover()– sets x-user-id=3, x-user-role=Approver
 */
require("./env");
const axios = require("axios");

const BASE_URL = process.env.API_BASE_URL || "http://localhost:3000";

function makeClient(headers = {}) {
  return axios.create({
    baseURL: BASE_URL,
    validateStatus: () => true, // never throw on HTTP error status
    headers,
  });
}

const api = makeClient();

function asAdmin() {
  return makeClient({ "x-user-id": "1", "x-user-role": "Admin" });
}

function asEditor() {
  return makeClient({ "x-user-id": "2", "x-user-role": "Editor" });
}

function asApprover() {
  return makeClient({ "x-user-id": "3", "x-user-role": "Approver" });
}

module.exports = { api, asAdmin, asEditor, asApprover, BASE_URL };
