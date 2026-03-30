import LivingCanvas from '@/components/LivingCanvas';

export default function Home() {
  return (
    <main className="relative min-h-screen flex items-center justify-center">
      <LivingCanvas />
      <h1 className="text-4xl font-light tracking-widest text-white/80 select-none">
        hello world
      </h1>
    </main>
  );
}
