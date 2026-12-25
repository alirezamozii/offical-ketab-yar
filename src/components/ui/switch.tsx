'use client';

import * as React from 'react';
import * as SwitchPrimitive from '@radix-ui/react-switch';

import { cn } from '@/lib/utils';

function Switch({ className, ...props }: React.ComponentProps<typeof SwitchPrimitive.Root>) {
  return (
    <SwitchPrimitive.Root
      data-slot="switch"
      className={cn(
        'peer data-[state=checked]:bg-primary data-[state=unchecked]:bg-input focus-visible:border-ring focus-visible:ring-ring/50 dark:data-[state=unchecked]:bg-input/80 inline-flex h-5 w-9 shrink-0 items-center rounded-full p-0.5 shadow-xs transition-[color,background-color,border-color,box-shadow] outline-none focus-visible:ring-[3px] forced-colors:outline forced-colors:outline-1 disabled:cursor-not-allowed disabled:opacity-50',
        className,
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb
        data-slot="switch-thumb"
        className={cn(
          'bg-background dark:data-[state=unchecked]:bg-foreground dark:data-[state=checked]:bg-primary-foreground pointer-events-none block size-4 rounded-full shadow-xs ring-0 transition-transform duration-200 ease-out data-[state=unchecked]:translate-x-0 data-[state=checked]:translate-x-full [&:dir(rtl)]:data-[state=checked]:-translate-x-full',
        )}
      />
    </SwitchPrimitive.Root>
  );
}

export { Switch };
