export default function AboutPage() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
      <div className="rounded-2xl border border-stone-200 bg-white p-8">
        <span className="rounded-full bg-brand-soft px-3 py-1 text-xs font-semibold text-brand-deep">
          Portfolio Architecture Overview
        </span>
        <h1 className="mt-3 text-3xl font-bold text-stone-900">
          About Ruchi Foodline – AI Commerce &amp; Intelligence Platform
        </h1>
        <p className="mt-4 text-sm leading-relaxed text-stone-600">
          This is an independent full-stack portfolio project demonstrating how a modern food, spices, pasta, and pantry commerce business can integrate consumer e-commerce, FEFO warehouse batch control, B2B distributor wholesale operations, and Python machine learning intelligence on a shared PostgreSQL database.
        </p>
        <div className="mt-6 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs leading-relaxed text-amber-900">
          <strong>Provenance Notice:</strong> This platform is not Ruchi Foodline&apos;s actual internal production software. Any sales or inventory analytics referencing the two supplied CSV datasets are explicitly labeled as unverified external sample datasets (<code>SAMPLE_SALES_DATASET</code> and <code>SAMPLE_INVENTORY_DATASET</code>) and kept isolated from transactional demo data (<code>REAL_AUTHORIZED_DATA</code>).
        </div>
      </div>
    </div>
  );
}
