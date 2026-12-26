import { GenieChat } from "@/features/genie/genie-chat";

export default function GeniePage({
  searchParams,
}: {
  searchParams: { prompt?: string };
}) {
  return (
    <GenieChat
      providerConfigured={Boolean(process.env.GEMINI_API_KEY?.trim())}
      initialPrompt={searchParams.prompt ?? ""}
    />
  );
}
