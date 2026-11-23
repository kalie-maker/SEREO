"use client";

import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { z } from "zod";
import { createRestaurantSchema } from "@/lib/domain/schemas";
import { createRestaurantAction } from "@/app/(auth)/actions";
import { slugify } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/label";

export function CreateRestaurantForm() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const form = useForm<z.infer<typeof createRestaurantSchema>>({
    resolver: zodResolver(createRestaurantSchema),
    defaultValues: { name: "", slug: "" },
  });

  return (
    <form
      className="grid gap-4"
      onSubmit={form.handleSubmit(async (values) => {
        setError(null);
        const res = await createRestaurantAction(values);
        if (!res.ok) return setError(res.error);
        router.push(`/r/${res.data!.id}/admin`);
        router.refresh();
      })}
    >
      <Field label="Nombre del establecimiento" htmlFor="name" error={form.formState.errors.name?.message}>
        <Input
          id="name"
          {...form.register("name", {
            onChange: (e) => {
              if (!form.getFieldState("slug").isDirty) form.setValue("slug", slugify(e.target.value));
            },
          })}
        />
      </Field>
      <Field label="Identificador" htmlFor="slug" error={form.formState.errors.slug?.message} hint="Solo minúsculas, números y guiones">
        <Input id="slug" {...form.register("slug")} />
      </Field>
      {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
      <Button type="submit" disabled={form.formState.isSubmitting}>Crear restaurante</Button>
    </form>
  );
}
