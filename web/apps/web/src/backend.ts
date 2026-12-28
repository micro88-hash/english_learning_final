import { createBackend, type BackendClient } from '@lola/data';

/** The database of the app. It runs in a worker; every method returns a promise. */
export const backend: BackendClient = createBackend();
