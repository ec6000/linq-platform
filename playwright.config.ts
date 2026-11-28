import { defineConfig, devices } from "@playwright/test"

export default defineConfig({
  testDir: "./tests/browser",
  timeout: 60000,
  workers: 1,
  use: { baseURL: "http://localhost:3100", trace: "retain-on-failure" },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 1000 } } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
  webServer: {
    command: "pnpm dev --port 3100",
    url: "http://localhost:3100/login",
    timeout: 120000,
    env: {
      NEXT_PUBLIC_FIREBASE_EMULATOR: "true",
      NEXT_PUBLIC_FIREBASE_API_KEY: "demo-key",
      NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: "demo-linq.firebaseapp.com",
      NEXT_PUBLIC_FIREBASE_PROJECT_ID: "demo-linq",
      NEXT_PUBLIC_FIREBASE_APP_ID: "demo-app",
      NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET: "demo-linq.appspot.com",
      NEXT_PUBLIC_GOOGLE_MAPS_API_KEY: "",
    },
  },
})
