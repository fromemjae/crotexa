#!/usr/bin/env node
/**
 * Makes the VAPID key pair for web push (once per deployment; changing it later unsubscribes
 * every phone). Run: npm run push:keys. Nothing is written to disk or sent anywhere.
 */
import { generateKeyPair } from "../src/push/webpush.ts";

const { publicKey, privateKey } = await generateKeyPair();
console.log(`Public key (.env, GitHub variable and Worker secret VAPID_PUBLIC_KEY):
EXPO_PUBLIC_VAPID_PUBLIC_KEY=${publicKey}

Private key (Worker secret VAPID_PRIVATE_KEY only; never in .env or the repo):
${privateKey}`);
