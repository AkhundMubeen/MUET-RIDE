import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  BrowserRouter,
  Outlet,
  Route,
  Routes,
  useMatch,
} from "react-router-dom";
import Index from "./pages/Index";
import { lazy, Suspense, useEffect, useState } from "react";
import NotFound from "./pages/NotFound";

const CommunityChat = lazy(() => import("./pages/CommunityChat"));
const queryClient = new QueryClient();

function RideLayout() {
  const atHome = !!useMatch({ path: "/", end: true });
  const [visited, setVisited] = useState(atHome);
  useEffect(() => {
    if (atHome) setVisited(true);
  }, [atHome]);
  return (
    <>
      {(atHome || visited) && (
        <div hidden={!atHome} className="h-full">
          <Index />
        </div>
      )}
      <Outlet />
    </>
  );
}

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <BrowserRouter>
        <Routes>
          <Route element={<RideLayout />}>
            <Route index element={<></>} />
            <Route
              path="/chat"
              element={
                <Suspense fallback={<p role="status">Loading chat…</p>}>
                  <CommunityChat />
                </Suspense>
              }
            />
          </Route>
          {/* ADD ALL CUSTOM ROUTES ABOVE THE CATCH-ALL "*" ROUTE */}
          <Route path="*" element={<NotFound />} />
        </Routes>
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
