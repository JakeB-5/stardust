// useForm hook for @stardust/ui – form state management with validation
import { useState, useCallback, useRef } from 'react';

// ---- Minimal validation schema interface ----
// Compatible with @stardust/validation's Schema interface
export interface FieldValidator<T> {
  /** Returns error message string or undefined if valid */
  validate: (value: T) => string | undefined;
}

export type FormSchema<T extends Record<string, unknown>> = {
  [K in keyof T]?: FieldValidator<T[K]>;
};

export type FormErrors<T> = Partial<Record<keyof T, string>>;
export type FormTouched<T> = Partial<Record<keyof T, boolean>>;
export type FormDirty<T> = Partial<Record<keyof T, boolean>>;

export interface FormState<T extends Record<string, unknown>> {
  values: T;
  errors: FormErrors<T>;
  touched: FormTouched<T>;
  dirty: FormDirty<T>;
  isSubmitting: boolean;
  isValid: boolean;
  isDirty: boolean;
}

export interface UseFormReturn<T extends Record<string, unknown>> {
  values: T;
  errors: FormErrors<T>;
  touched: FormTouched<T>;
  dirty: FormDirty<T>;
  isSubmitting: boolean;
  isValid: boolean;
  isDirty: boolean;
  /** Get props for a field input */
  getFieldProps: (name: keyof T) => {
    value: T[keyof T];
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => void;
    onBlur: () => void;
    name: string;
  };
  /** Set a single field value */
  setValue: <K extends keyof T>(name: K, value: T[K]) => void;
  /** Set multiple values at once */
  setValues: (values: Partial<T>) => void;
  /** Set a field error manually */
  setError: (name: keyof T, message: string) => void;
  /** Clear a field error */
  clearError: (name: keyof T) => void;
  /** Mark field as touched */
  setTouched: (name: keyof T, value?: boolean) => void;
  /** Validate all fields; returns true if valid */
  validate: () => boolean;
  /** Validate a single field */
  validateField: (name: keyof T) => string | undefined;
  /** Handle form submit */
  handleSubmit: (
    onSubmit: (values: T) => void | Promise<void>
  ) => (e?: React.FormEvent) => Promise<void>;
  /** Reset form to initial values */
  reset: (newValues?: Partial<T>) => void;
}

export function useForm<T extends Record<string, unknown>>(
  initialValues: T,
  schema?: FormSchema<T>
): UseFormReturn<T> {
  const initialRef = useRef(initialValues);
  const [values, setValuesState] = useState<T>({ ...initialValues });
  const [errors, setErrorsState] = useState<FormErrors<T>>({});
  const [touched, setTouchedState] = useState<FormTouched<T>>({});
  const [dirty, setDirtyState] = useState<FormDirty<T>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);

  const validateField = useCallback(
    (name: keyof T): string | undefined => {
      if (!schema || !schema[name]) return undefined;
      const validator = schema[name]!;
      return validator.validate(values[name] as T[keyof T]);
    },
    [schema, values]
  );

  const validate = useCallback((): boolean => {
    if (!schema) return true;
    const newErrors: FormErrors<T> = {};
    let valid = true;
    for (const key of Object.keys(schema) as (keyof T)[]) {
      const err = schema[key]?.validate(values[key] as T[keyof T]);
      if (err) {
        newErrors[key] = err;
        valid = false;
      }
    }
    setErrorsState(newErrors);
    return valid;
  }, [schema, values]);

  const setValue = useCallback(<K extends keyof T>(name: K, value: T[K]) => {
    setValuesState((prev) => ({ ...prev, [name]: value }));
    setDirtyState((prev) => ({ ...prev, [name]: value !== initialRef.current[name] }));
    if (schema?.[name]) {
      const err = schema[name]!.validate(value);
      setErrorsState((prev) => ({ ...prev, [name]: err }));
    }
  }, [schema]);

  const setValues = useCallback((partial: Partial<T>) => {
    setValuesState((prev) => ({ ...prev, ...partial }));
    const newDirty: FormDirty<T> = {};
    for (const k of Object.keys(partial) as (keyof T)[]) {
      newDirty[k] = partial[k] !== initialRef.current[k];
    }
    setDirtyState((prev) => ({ ...prev, ...newDirty }));
  }, []);

  const setError = useCallback((name: keyof T, message: string) => {
    setErrorsState((prev) => ({ ...prev, [name]: message }));
  }, []);

  const clearError = useCallback((name: keyof T) => {
    setErrorsState((prev) => {
      const next = { ...prev };
      delete next[name];
      return next;
    });
  }, []);

  const setTouched = useCallback((name: keyof T, value = true) => {
    setTouchedState((prev) => ({ ...prev, [name]: value }));
  }, []);

  const getFieldProps = useCallback(
    (name: keyof T) => ({
      value: values[name],
      name: name as string,
      onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
        const rawValue: unknown = e.target.type === 'checkbox'
          ? (e.target as HTMLInputElement).checked
          : e.target.value;
        setValue(name, rawValue as T[keyof T]);
      },
      onBlur: () => {
        setTouched(name, true);
        // Validate on blur
        if (schema?.[name]) {
          const err = schema[name]!.validate(values[name] as T[keyof T]);
          setErrorsState((prev) => ({ ...prev, [name]: err }));
        }
      },
    }),
    [values, schema, setValue, setTouched]
  );

  const handleSubmit = useCallback(
    (onSubmit: (values: T) => void | Promise<void>) =>
      async (e?: React.FormEvent) => {
        e?.preventDefault();
        // Touch all fields
        const allTouched: FormTouched<T> = {};
        for (const k of Object.keys(values) as (keyof T)[]) {
          allTouched[k] = true;
        }
        setTouchedState(allTouched);
        const valid = validate();
        if (!valid) return;
        setIsSubmitting(true);
        try {
          await onSubmit(values);
        } finally {
          setIsSubmitting(false);
        }
      },
    [validate, values]
  );

  const reset = useCallback((newValues?: Partial<T>) => {
    const next = newValues ? { ...initialRef.current, ...newValues } : { ...initialRef.current };
    setValuesState(next);
    setErrorsState({});
    setTouchedState({});
    setDirtyState({});
    setIsSubmitting(false);
  }, []);

  const isValid = Object.values(errors).every((e) => !e);
  const isDirty = Object.values(dirty).some(Boolean);

  return {
    values,
    errors,
    touched,
    dirty,
    isSubmitting,
    isValid,
    isDirty,
    getFieldProps,
    setValue,
    setValues,
    setError,
    clearError,
    setTouched,
    validate,
    validateField,
    handleSubmit,
    reset,
  };
}
