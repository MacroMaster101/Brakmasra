"use client";

import { EditorGuard } from "@/components/control-room/editor-guard";
import { ProductForm } from "@/components/control-room/product-form";
import { ProductPhotos } from "@/components/control-room/product-photos";
import { SectionGate, SectionPanel } from "@/components/control-room/shared";
import { BackLink, Notice } from "@/components/control-room/store-shared";
import type { SectionData } from "@/lib/control-room-validation";
import type { TextKey } from "@/lib/i18n";
import type { AdminProduct } from "@/lib/store-admin";

/** Product details and stock, then its photos once the product exists. */
export function ProductEditor({ data, canManage, canCustomizeAddress = false, notice }: {
  data: SectionData<AdminProduct | null>;
  canManage: boolean;
  canCustomizeAddress?: boolean;
  notice: TextKey | null;
}) {
  return (
    <EditorGuard>
      <BackLink href="/admin/products" label="crsBackToProducts" />
      <SectionGate data={data}>
        {(product) => (
          <>
            <SectionPanel
              page
              id="crs-product-title"
              title={product ? (canManage ? "crsEditProduct" : "crsViewProduct") : "crsNewProduct"}
              desc={!canManage ? "crsViewOnly" : product ? "crsEditProductDesc" : "crsNewProductDesc"}
            >
              <Notice text={notice} />
              {/* Stable identity keeps unsaved work in other sections during a save. */}
              <ProductForm key={product?.id ?? "new"} product={product} canManage={canManage} canCustomizeAddress={canCustomizeAddress} />
            </SectionPanel>
            {product
              ? <ProductPhotos productId={product.id} images={product.images} canManage={canManage} />
              : null}
          </>
        )}
      </SectionGate>
    </EditorGuard>
  );
}
