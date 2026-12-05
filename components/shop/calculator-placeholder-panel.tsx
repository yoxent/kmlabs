export function CalculatorPlaceholderPanel({ title }: { title: string }) {
  return (
    <div className="p-6">
      <h1 className="text-lg font-semibold tracking-tight">{title}</h1>
      <p className="mt-2 text-sm text-muted-foreground">Coming soon.</p>
    </div>
  );
}