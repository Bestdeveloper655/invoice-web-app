import { startMonitoring } from "@/lib/monitoring";

// Runs before the page becomes interactive, so early errors are caught too.
void startMonitoring();
