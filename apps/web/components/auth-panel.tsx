import { BookOpen } from "lucide-react";

export function AuthPanel({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <main className="grid min-h-screen place-items-center bg-stone-100 px-4 py-10">
      <section className="w-full max-w-md bg-white p-6 shadow-sm">
        <div className="mb-6 flex items-center gap-3">
          <div className="grid size-10 place-items-center rounded-md bg-moss text-white">
            <BookOpen size={19} />
          </div>
          <div>
            <p className="text-sm font-semibold text-stone-950">
              JEA Editorial
            </p>
            <h1 className="text-xl font-semibold text-stone-950">{title}</h1>
          </div>
        </div>
        {children}
      </section>
    </main>
  );
}
