/**
 * Holiday Gift Order Form — single-step React island (/holiday-gift/)
 * Fields: Size, Full Name, Email, Shipping Address 1/2, City, State, ZIP
 * Posts to /api/sendgrid-holiday-gift (email; rejects emails not in
 * HOLIDAY_EMAILS), then — if approved — /api/google-sheet (type
 * 'holiday-gift' → its own sheet tab).
 */
import { useState, useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { Input, Select } from './FormFields';

interface FormHolidayGiftProps {
  classes?: string;
  submitLabel?: string;
}

// Matches the size chart on the page (unit: inches)
const SIZES = ['3XS', '2XS', 'XS', 'S', 'M', 'L', 'XL', '2XL', '3XL', '4XL', '5XL'];

// localStorage key for the placed order (JSON string)
export const ORDER_STORAGE_KEY = 'holidayGiftOrder';

interface PlacedOrder {
  size:     string;
  name:     string;
  email:    string;
  address1: string;
  address2?: string;
  city:     string;
  state:    string;
  zip:      string;
  placedAt: string;
}

/** Success message + recap of the order (also shown on return visits) */
function OrderRecap({ order, justPlaced }: { order: PlacedOrder; justPlaced: boolean }) {
  const firstName = order.name?.trim().split(/\s+/)[0];
  const placedOn  = order.placedAt
    ? new Date(order.placedAt).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })
    : null;

  return (
    <div id="holidayFormConfirmation" className="bg-rm-black text-white py-6 px-6 mt-3" role="status">
      <p className="font-basic-sans font-bold text-21px leading-28px">
        {justPlaced
          ? `Thank you${firstName ? `, ${firstName}` : ''}! Your order has been placed.`
          : `You've already placed your order${placedOn ? ` on ${placedOn}` : ''}.`}
      </p>
      <p className='font-basic-sans'>Your vest will be delivered in early January.</p>
      <dl className="font-basic-sans text-18px leading-26px mt-4 grid grid-cols-[max-content_1fr] gap-x-6 gap-y-2">
        <dt className="font-bold">Size</dt>
        <dd>{order.size}</dd>
        <dt className="font-bold">Ship to</dt>
        <dd>
          {order.name}<br />
          {order.address1}<br />
          {order.address2 && <>{order.address2}<br /></>}
          {order.city}, {order.state} {order.zip}
        </dd>
        <dt className="font-bold">Email</dt>
        <dd className="break-all">{order.email}</dd>
      </dl>

      <p className="font-basic-sans font-bold text-18px leading-26px mt-5">
        Happy holidays from everyone at the Barn. Need to change something? Email{' '}
        <a href="mailto:aquincy@ridgemarketing.com" className="underline">aquincy@ridgemarketing.com</a>.
      </p>
    </div>
  );
}

const btnBase =
  'inline-block text-21px font-stratos uppercase py-3 px-16 text-center font-normal border-2 border-solid transition-all ease-in-out cursor-pointer min-w-[210px]';
const btnStyle =
  'SOLID_GREEN_HOVER_DARK text-rm-black border-rm-green bg-rm-green hover:bg-rm-black hover:text-rm-white hover:border-rm-black';

export default function FormHolidayGift({ classes = '', submitLabel = 'PLACE MY GIFT ORDER' }: FormHolidayGiftProps) {
  const { register, handleSubmit, reset, setValue, watch, formState: { errors } } = useForm();
  const [status, setStatus]                                                       = useState<string | false>(false);
  // The placed order (from this submit, or saved in localStorage on an earlier
  // visit). When set, the form is replaced by the order recap.
  const [placedOrder, setPlacedOrder]                                             = useState<PlacedOrder | null>(null);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(ORDER_STORAGE_KEY);
      if (saved) setPlacedOrder(JSON.parse(saved));
    } catch {}
  }, []);

  // Prefill from the invite link: /holiday-gift/?email=…&full_name=…
  // (client-only — the page is static, so the query string isn't known at build)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const email  = params.get('email');
    const name   = params.get('full_name');
    if (email) setValue('email', email.trim());
    if (name)  setValue('name', name.trim());
  }, []);

  // setValue doesn't focus the field, so keep the sliding labels up when filled
  const nameFilled  = !!watch('name');
  const emailFilled = !!watch('email');

  const onSubmit = async (data: any) => {
    setStatus('processing');
    const message   = JSON.stringify(data);
    const sheetData = { ...data, type: 'holiday-gift', source: 'Holiday Gift Order Form', urlSource: window.location.href };

    try {
      // Email first: the endpoint checks HOLIDAY_EMAILS, and a rejected
      // email shouldn't land in the orders sheet
      const res = await fetch('/api/sendgrid-holiday-gift.json', {
        body: JSON.stringify({ email: data.email, message }),
        headers: { 'Content-Type': 'application/json' },
        method: 'POST',
      });

      const { error, notApproved, order } = await res.json();
      if (notApproved) {
        setStatus('not-approved');
        return;
      }

      // Approved: log even if the email failed, so the order isn't lost
      try {
        await fetch('/api/google-sheet.json', {
          body: JSON.stringify({ message: JSON.stringify(sheetData) }),
          headers: { 'Content-Type': 'application/json' },
          method: 'POST',
        });
      } catch (sheetErr) {
        console.warn('[FormHolidayGift] google-sheet logging failed', sheetErr);
      }

      if (error) {
        setStatus('fail-email');
        return;
      }

      const placed: PlacedOrder = { ...(order ?? data), placedAt: new Date().toISOString() };
      try {
        localStorage.setItem(ORDER_STORAGE_KEY, JSON.stringify(placed));
      } catch (storageErr) {
        console.warn('[FormHolidayGift] could not save order to localStorage', storageErr);
      }

      setPlacedOrder(placed);
      setStatus('success');
      reset();

      if (typeof window !== 'undefined' && (window as any).dataLayer?.push) {
        (window as any).dataLayer.push({ event: 'Holiday Gift Order Submission' });
      }
    } catch {
      setStatus('fail-email');
    }
  };

  if (placedOrder) {
    return <OrderRecap order={placedOrder} justPlaced={status === 'success'} />;
  }

  return (
      <form onSubmit={handleSubmit(onSubmit)} className={classes}>
        {Object.keys(errors).length > 0 && (
          <div className="bg-[#E10000] text-white py-3 px-6 mt-3 mb-6">
            {errors.size && <p className="font-bold">Size is required</p>}
            {errors.name && <p className="font-bold">Full Name is required</p>}
            {errors.email && <p className="font-bold">Email is required</p>}
            {errors.address1 && <p className="font-bold">Shipping Address is required</p>}
            {errors.city && <p className="font-bold">City is required</p>}
            {errors.state && <p className="font-bold">State is required</p>}
            {errors.zip && <p className="font-bold">ZIP is required</p>}
          </div>
        )}

        {status === 'fail-email' && (
          <div className="bg-[#E10000] text-white py-3 px-6 mt-3 mb-6">
            <p className="font-bold">
              There was an error placing your order. Please try again. If the issue persists, let us know at{' '}
              <a href="mailto:aquincy@ridgemarketing.com" className="underline">aquincy@ridgemarketing.com</a>.
            </p>
          </div>
        )}

        {status === 'not-approved' && (
          <div className="bg-[#E10000] text-white py-3 px-6 mt-3 mb-6">
            <p className="font-bold">
              That email isn't on our gift list. Please use the email address your invitation was sent to, or email{' '}
              <a href="mailto:aquincy@ridgemarketing.com" className="underline">aquincy@ridgemarketing.com</a>.
            </p>
          </div>
        )}

        {/* Sliding-label fields (Gatsby FormFields) */}
        <span className="mb-6 block"><Select register={register} errors={errors} required name="size" label="Size" options={SIZES} textColor="black" fontWeight="light" /></span>
        <span className="mb-6 block"><Input register={register} errors={errors} required type="text" name="name" label="Full Name" textColor="black" fontWeight="light" filled={nameFilled} /></span>
        <span className="mb-6 block"><Input register={register} errors={errors} required type="email" name="email" label="Email" textColor="black" fontWeight="light" filled={emailFilled} /></span>
        <span className="mb-6 block"><Input register={register} errors={errors} required type="text" name="address1" label="Shipping Address Line 1" textColor="black" fontWeight="light" /></span>
        <span className="mb-6 block"><Input register={register} errors={errors} type="text" name="address2" label="Shipping Address Line 2" textColor="black" fontWeight="light" /></span>
        <span className="mb-6 block"><Input register={register} errors={errors} required type="text" name="city" label="City" textColor="black" fontWeight="light" /></span>
        <div className="grid grid-cols-2 gap-x-12">
          <span className="mb-6 block"><Input register={register} errors={errors} required type="text" name="state" label="State" textColor="black" fontWeight="light" /></span>
          <span className="mb-6 block"><Input register={register} errors={errors} required type="text" name="zip" label="ZIP" textColor="black" fontWeight="light" /></span>
        </div>

        <div className="mt-4">
          <button
            className={`${status === 'processing' ? 'opacity-50' : ''} ${btnBase} ${btnStyle}`}
            type="submit"
            disabled={status === 'processing'}
          >
            {status === 'processing' ? 'Sending...' : submitLabel}
          </button>
        </div>
      </form>
  );
}
