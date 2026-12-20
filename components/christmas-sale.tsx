"use client";

import { Great_Vibes } from "next/font/google";
import Image from "@/components/store-image";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { useLanguage } from "@/components/language-provider";
import type { Product } from "@/data/products";
import { bestDiscount } from "@/lib/product-pricing";

const script = Great_Vibes({ weight: "400", subsets: ["latin"], display: "swap", preload: false });

/** Santa in front of red curtains. It says "Sale" only when something really is reduced. */
export function ChristmasSale({ products, commerceEnabled }: { products: Product[]; commerceEnabled: boolean }) {
  const { t, lang } = useLanguage();
  const percent = commerceEnabled ? bestDiscount(products) : 0;

  return (
    <section className="page-shell xmas-sale" aria-labelledby="xmas-sale-title">
      <div className="xmas-sale-stage">
        <Image className="xmas-sale-scene" src="/images/events/santa-fir.webp" alt="" fill sizes="(max-width: 767px) 180vw, 100vw" quality={90} />
        <div className="xmas-sale-copy">
          <h2 id="xmas-sale-title">
            <span className={`xmas-sale-script ${lang === "en" ? script.className : ""}`}>{t.xmasScript} </span>
            <span className="xmas-sale-word">{percent ? t.xmasSale : t.xmasGifts}</span>
          </h2>
          <p className="xmas-sale-offer">{percent ? t.xmasUpTo(percent) : t.xmasGiftLine}</p>
          <Link className="button xmas-sale-link" href="/shop">{t.xmasShop}<ArrowRight aria-hidden="true" /></Link>
        </div>
        <div className="xmas-sale-prints">
          <span><Image src="/images/shoot/duo-lean.webp" alt={t.lookbookLeanAlt} width={300} height={400} sizes="220px" /></span>
          <span><Image src="/images/shoot/duo-seated.webp" alt={t.lookbookSeatedAlt} width={300} height={400} sizes="220px" /></span>
        </div>
      </div>
    </section>
  );
}
