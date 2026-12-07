"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";
import { AuthProvider } from "../lib/auth";
import { PlatformBrandingProvider } from "../components/platform-branding-provider";
import { MaintenanceGate } from "../components/maintenance-gate";
import { PlatformIdentityProvider } from "../components/platform-identity-provider";

export function Providers({ children }: { children: React.ReactNode }) {
  const [client] = useState(() => new QueryClient());
  return (
    <QueryClientProvider client={client}>
      <AuthProvider>
        <PlatformIdentityProvider>
          <PlatformBrandingProvider>
            <MaintenanceGate>{children}</MaintenanceGate>
          </PlatformBrandingProvider>
        </PlatformIdentityProvider>
      </AuthProvider>
    </QueryClientProvider>
  );
}
