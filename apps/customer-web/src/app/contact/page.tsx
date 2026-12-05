'use client';

import React, { useState } from 'react';
import { Mail, MapPin, Phone, Clock } from 'lucide-react';

export default function ContactPage() {
  const [sent, setSent] = useState(false);

  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <div className="border-b border-stone-200 pb-4">
        <span className="text-xs font-bold uppercase tracking-widest text-[#8B0000]">Reach Our Team</span>
        <h1 className="font-serif text-3xl font-bold text-stone-900">Contact &amp; Support</h1>
        <p className="mt-1 text-sm text-stone-600">
          Have questions about orders, bulk distributor onboarding, or this portfolio platform? Reach us directly below.
        </p>
      </div>

      <div className="mt-8 grid gap-8 lg:grid-cols-5">
        <div className="space-y-4 lg:col-span-2">
          <div className="rounded-2xl border border-stone-200 bg-white p-5 space-y-4">
            <h2 className="font-serif text-lg font-bold text-[#8B0000]">Portfolio Support Channels</h2>
            <div className="flex items-start gap-3 text-sm">
              <Mail className="mt-0.5 h-4 w-4 shrink-0 text-[#00572B]" aria-hidden="true" />
              <div>
                <div className="font-semibold text-stone-900">Support Email</div>
                <a href="mailto:support@ruchifoodline.demo" className="text-stone-600 hover:underline">
                  support@ruchifoodline.demo
                </a>
              </div>
            </div>
            <div className="flex items-start gap-3 text-sm">
              <Phone className="mt-0.5 h-4 w-4 shrink-0 text-[#00572B]" aria-hidden="true" />
              <div>
                <div className="font-semibold text-stone-900">Customer &amp; Wholesale Desk</div>
                <div className="text-stone-600">+91-671-000-0100 (Demo Helpline)</div>
              </div>
            </div>
            <div className="flex items-start gap-3 text-sm">
              <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#00572B]" aria-hidden="true" />
              <div>
                <div className="font-semibold text-stone-900">Demo Warehouse Hubs</div>
                <div className="text-stone-600">Cuttack Central Spice Hub &amp; Bhubaneswar Depot, Odisha</div>
              </div>
            </div>
            <div className="flex items-start gap-3 text-sm">
              <Clock className="mt-0.5 h-4 w-4 shrink-0 text-[#00572B]" aria-hidden="true" />
              <div>
                <div className="font-semibold text-stone-900">Operating Hours</div>
                <div className="text-stone-600">Mon–Sat, 9:00 AM – 7:00 PM IST</div>
              </div>
            </div>
          </div>
        </div>

        <div className="lg:col-span-3">
          {sent ? (
            <div role="status" className="rounded-2xl border border-emerald-200 bg-emerald-50 p-6 text-sm font-medium text-[#00572B]">
              Thank you! Your inquiry has been logged in this portfolio demonstration session.
            </div>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setSent(true);
              }}
              className="space-y-4 rounded-2xl border border-stone-200 bg-white p-6"
            >
              <h2 className="font-serif text-lg font-bold text-stone-900">Send a Message</h2>
              <div>
                <label htmlFor="contact-name" className="block text-xs font-semibold text-stone-700">Full Name</label>
                <input id="contact-name" required placeholder="Your Name" className="mt-1 w-full rounded-xl border border-stone-300 px-3.5 py-2.5 text-sm focus:border-[#8B0000] focus:outline-none" />
              </div>
              <div>
                <label htmlFor="contact-email" className="block text-xs font-semibold text-stone-700">Email Address</label>
                <input id="contact-email" required type="email" placeholder="you@example.com" className="mt-1 w-full rounded-xl border border-stone-300 px-3.5 py-2.5 text-sm focus:border-[#8B0000] focus:outline-none" />
              </div>
              <div>
                <label htmlFor="contact-msg" className="block text-xs font-semibold text-stone-700">Message</label>
                <textarea id="contact-msg" required rows={4} placeholder="How can we assist you?" className="mt-1 w-full rounded-xl border border-stone-300 px-3.5 py-2.5 text-sm focus:border-[#8B0000] focus:outline-none" />
              </div>
              <button className="rounded-full bg-[#8B0000] px-6 py-2.5 text-sm font-semibold text-white transition hover:bg-[#C81017] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8B0000] focus-visible:ring-offset-2">
                Send Message
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
