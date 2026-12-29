import { resetStore } from "./store.js";

const store = resetStore();
console.log(`Seeded ${store.clinic.name} with ${store.tokens.length} tokens.`);
