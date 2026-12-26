"use client";

import { useState } from "react";
import { QueryClient, QueryClientProvider, MutationCache, QueryCache } from "@tanstack/react-query";
import { ToastProvider, useToast } from "./ui/Toast";
import { AppHeader } from "./AppHeader";
import { AppSidebar } from "./AppSidebar";

function QueryClientWrapper({ children }: { children: React.ReactNode }) {
  const toast = useToast();

  const [queryClient] = useState(() => new QueryClient({
    queryCache: new QueryCache({
      onError: (error) => {
        toast.error(error instanceof Error ? error.message : "データの取得に失敗しました");
      },
    }),
    mutationCache: new MutationCache({
      onError: (error) => {
        toast.error(error instanceof Error ? error.message : "操作に失敗しました");
      },
      // 画面側でまとめて知らせる保存は meta.ownMessage を付ける（同じ操作の知らせを2つ重ねない）
      onSuccess: (_data, _variables, _result, mutation) => {
        if (!mutation.meta?.ownMessage) toast.success("保存しました");
      },
    }),
    defaultOptions: {
      queries: {
        staleTime: 1000 * 60, // 1 minute
        retry: 1,
        refetchOnWindowFocus: false,
      },
    },
  }));

  return (
    <QueryClientProvider client={queryClient}>
      {children}
    </QueryClientProvider>
  );
}

export function ClientLayout({ children }: { children: React.ReactNode }) {
  return (
    <ToastProvider>
      <QueryClientWrapper>
        <AppHeader />
        <AppSidebar />
        <main className="min-h-[calc(100vh-3.5rem)] bg-slate-50 lg:min-h-screen lg:pl-[4.5rem]">{children}</main>
      </QueryClientWrapper>
    </ToastProvider>
  );
}
