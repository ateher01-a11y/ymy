"use client";

import { startTransition, type FormEvent } from "react";

/**
 * React resets a <form action> after every submit, which wipes long forms when the server
 * returns a validation error. Submitting through onSubmit keeps what the user typed.
 */
export function keepValues(action: (fd: FormData) => void) {
  return (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    startTransition(() => action(fd));
  };
}
