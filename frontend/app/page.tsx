import { Button } from "@/components/ui/button";

export default function Home() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-4 p-6">
      <h1 className="text-2xl font-semibold">CODGuard</h1>
      <p className="text-muted-foreground">ক্যাশ অন ডেলিভারি ঝুঁকি যাচাই</p>
      <Button>শুরু করুন</Button>
    </main>
  );
}
