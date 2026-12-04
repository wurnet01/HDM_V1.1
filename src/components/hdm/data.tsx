import { useQuery } from "@tanstack/react-query";
import { getBootstrap } from "@/lib/social/api";
import { useCurrentUserState } from "@/lib/auth/use-current-user";

export function useBootstrap() {
  const { user, isPending } = useCurrentUserState();
  return useQuery({
    queryKey: ["bootstrap"],
    enabled: !isPending && Boolean(user),
    queryFn: () => getBootstrap(),
    refetchInterval: 15_000,
  });
}
