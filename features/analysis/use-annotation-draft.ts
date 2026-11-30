"use client";
import { useState } from "react";
import type { Drawing, Row } from "@/types/workspace";

// Telestration draft being drawn or edited on the video. The workspace still
// decides when to load, save or clear it; this only keeps the pieces together.
export function useAnnotationDraft() {
  const [annotate, setAnnotate] = useState(false),
    [annotation, setAnnotation] = useState<Drawing[]>([]),
    [annotationId, setAnnotationId] = useState(""),
    [annotationSnapshot, setAnnotationSnapshot] = useState<Row | null>(null),
    [annotationStart, setAnnotationStart] = useState(0),
    [annotationEnd, setAnnotationEnd] = useState(0);
  return {
    annotate, setAnnotate, annotation, setAnnotation,
    annotationId, setAnnotationId, annotationSnapshot, setAnnotationSnapshot,
    annotationStart, setAnnotationStart, annotationEnd, setAnnotationEnd,
  };
}

export type AnnotationDraft = ReturnType<typeof useAnnotationDraft>;
