"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { MenuProduct } from "@/lib/domain/types";

export interface CartLine {
  key: string;
  product_id: string;
  name: string;
  price_cents: number; // solo para mostrar: el servidor recalcula
  quantity: number;
  notes: string;
}

function newKey() {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID().replace(/-/g, "")
    : `${Date.now()}${Math.random().toString(36).slice(2)}`;
}

function read(storageKey: string): CartLine[] {
  try {
    const raw = localStorage.getItem(storageKey);
    return raw ? (JSON.parse(raw) as CartLine[]) : [];
  } catch {
    return [];
  }
}

export function useCart(token: string) {
  const storageKey = `tf_cart_${token.slice(0, 12)}`;
  const [lines, setLines] = useState<CartLine[]>([]);
  const [idempotencyKey, setIdempotencyKey] = useState<string>(() => newKey());

  useEffect(() => {
    // Restaura el carrito tras la hidratación (localStorage no existe en SSR)
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLines(read(storageKey));
  }, [storageKey]);

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(lines));
    } catch {
      /* almacenamiento no disponible */
    }
  }, [lines, storageKey]);

  const add = useCallback((p: MenuProduct, quantity: number, notes: string) => {
    setLines((prev) => {
      const n = notes.trim();
      const existing = prev.find((l) => l.product_id === p.id && l.notes === n);
      if (existing) {
        return prev.map((l) => (l === existing ? { ...l, quantity: Math.min(20, l.quantity + quantity) } : l));
      }
      return [...prev, { key: newKey(), product_id: p.id, name: p.name, price_cents: p.price_cents, quantity, notes: n }];
    });
    setIdempotencyKey(newKey());
  }, []);

  const setQuantity = useCallback((key: string, quantity: number) => {
    setLines((prev) => (quantity <= 0 ? prev.filter((l) => l.key !== key) : prev.map((l) => (l.key === key ? { ...l, quantity: Math.min(20, quantity) } : l))));
    setIdempotencyKey(newKey());
  }, []);

  const clear = useCallback(() => {
    setLines([]);
    setIdempotencyKey(newKey());
  }, []);

  const removeProducts = useCallback((names: string[]) => {
    setLines((prev) => prev.filter((l) => !names.includes(l.name)));
    setIdempotencyKey(newKey());
  }, []);

  const totals = useMemo(
    () => ({
      count: lines.reduce((s, l) => s + l.quantity, 0),
      cents: lines.reduce((s, l) => s + l.quantity * l.price_cents, 0),
    }),
    [lines],
  );

  return { lines, add, setQuantity, clear, removeProducts, totals, idempotencyKey };
}
