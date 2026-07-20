"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Save, Send, Upload } from "lucide-react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { Button, Field } from "@jms/ui";

const schema = z.object({
  articleType: z.string().min(1),
  title: z.string().min(10),
  abstract: z.string().min(100),
  keywords: z.string().min(2),
  correspondingEmail: z.string().email(),
  coauthors: z.string().optional(),
  conflictOfInterest: z.string().min(1),
  dataAvailability: z.string().min(1),
  confirmation: z.boolean().refine(Boolean),
});

type FormData = z.infer<typeof schema>;

export function SubmissionWizard() {
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<FormData>({
    resolver: zodResolver(schema),
    defaultValues: { articleType: "Research Article" },
  });

  return (
    <form
      className="grid gap-6"
      onSubmit={handleSubmit(() => {
        window.alert("Submission validated.");
      })}
    >
      <section className="grid gap-4 bg-white p-5 shadow-sm md:grid-cols-2">
        <Field label="Article type">
          <select {...register("articleType")}>
            <option>Research Article</option>
            <option>Review Article</option>
            <option>Short Communication</option>
          </select>
        </Field>
        <Field label="Keywords">
          <input
            {...register("keywords")}
            placeholder="trade, growth, econometrics"
          />
        </Field>
        <div className="md:col-span-2">
          <Field label="Manuscript title">
            <input {...register("title")} />
          </Field>
          {errors.title && (
            <p className="mt-1 text-sm text-red-700">{errors.title.message}</p>
          )}
        </div>
        <div className="md:col-span-2">
          <Field label="Abstract">
            <textarea rows={6} {...register("abstract")} />
          </Field>
          {errors.abstract && (
            <p className="mt-1 text-sm text-red-700">
              {errors.abstract.message}
            </p>
          )}
        </div>
      </section>

      <section className="grid gap-4 bg-white p-5 shadow-sm md:grid-cols-2">
        <Field label="Corresponding author email">
          <input {...register("correspondingEmail")} />
        </Field>
        <Field label="Co-authors in order">
          <input
            {...register("coauthors")}
            placeholder="Name <email>; Name <email>"
          />
        </Field>
        <Field label="Conflict of interest">
          <textarea rows={4} {...register("conflictOfInterest")} />
        </Field>
        <Field label="Data availability">
          <textarea rows={4} {...register("dataAvailability")} />
        </Field>
      </section>

      <section className="grid gap-4 bg-white p-5 shadow-sm">
        <div className="flex min-h-32 items-center justify-center rounded-md border border-dashed border-stone-300 bg-stone-50">
          <div className="text-center">
            <Upload className="mx-auto text-stone-500" />
            <p className="mt-2 text-sm font-medium text-stone-700">
              Manuscript, title page, cover letter, supplementary files
            </p>
          </div>
        </div>
        <label className="flex items-start gap-3 text-sm text-stone-700">
          <input
            type="checkbox"
            className="mt-1 size-4"
            {...register("confirmation")}
          />
          <span>
            I confirm that all authors approve this submission and the
            manuscript is not under consideration elsewhere.
          </span>
        </label>
      </section>

      <div className="flex flex-wrap justify-end gap-3">
        <Button type="button" variant="secondary">
          <Save size={16} /> Save draft
        </Button>
        <Button type="submit">
          <Send size={16} /> Final submission
        </Button>
      </div>
    </form>
  );
}
