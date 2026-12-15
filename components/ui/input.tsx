import * as React from "react";

import { cn } from "@/lib/utils";

export interface InputProps
  extends React.InputHTMLAttributes<HTMLInputElement> {}

const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, type, ...props }, ref) => {
    return (
      <input
        data-theme-field=""
        type={type}
        className={cn(
          // text-base below md is NOT a design choice: iOS Safari zooms the
          // whole page in when a focused form control is smaller than 16px,
          // and the zoomed layout viewport is then wider than the screen, so
          // the right edge of the form is cut off and cannot be scrolled back.
          // 14px returns from md up, where no mobile browser zooms. Same rule
          // as the chat composer's textarea.
          "flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-base ring-offset-background file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 md:text-sm",
          className,
        )}
        ref={ref}
        {...props}
      />
    );
  },
);
Input.displayName = "Input";

export { Input };
