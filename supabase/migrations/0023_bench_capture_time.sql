alter table public.bench_marks
  add column captured_at timestamptz,
  add column clock_known boolean not null default true;

comment on column public.bench_marks.captured_at is
  'Device wall-clock time captured when the coach tapped, independent of game and video clocks.';
comment on column public.bench_marks.clock_known is
  'Whether clock_ms can be used for video alignment. Legacy marks retain their original behavior.';
