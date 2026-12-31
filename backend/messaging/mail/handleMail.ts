import { getPaymentDetailsWithNamesQuery } from "../../query/paymentQueries.js";
import { mailLogger } from "../../utils/logger.js";
import { mailsDuration } from "../../utils/metrics.js";
import { prepareMail } from "../../utils/prepareMail.js";
import { pool } from "../db.js";
import { mailServer } from "./worker.js";

export const handleMail = async (payment_id: bigint, recipent_email: string) => {
    const startTime = Date.now();
    let mailStatus: "success" | "failed" = "failed"; // default status

    let mail_role: "payment_sender" | "payment_receiver" | "payment_depositor" | "unknown" = "unknown";
    try {
        // get payment details from database
        const paymentQuery = getPaymentDetailsWithNamesQuery(payment_id);
        const paymentResult = await pool.query(paymentQuery);

        if (paymentResult.rowCount === 0) {
            mailLogger.error({
                message: 'Payment not found in database',
                payment_id
            });
            return {
                success: false,
                retryable: false,
                error: 'Payment not found in database'
            };
        }

        const payment = paymentResult.rows[0];

        let subject;

        mail_role = 'payment_depositor';
        if (payment.payment_type === 'TRANSFER') {
            if (payment.sender_email === recipent_email) {
                mail_role = 'payment_sender';
            } else if (payment.receiver_email === recipent_email) {
                mail_role = 'payment_receiver';
            }
        }

        if (mail_role === 'payment_sender') {
            subject = `You have sent a payment of ${payment.amount} ${payment.currency} to ${payment.receiver_name}`;
        } else if (mail_role === 'payment_receiver') {
            subject = `You have received a payment of ${payment.amount} ${payment.currency} from ${payment.sender_name}`;
        } else if (mail_role === 'payment_depositor') {
            subject = `You have deposited ${payment.amount} ${payment.currency} to your account`;
        }

        const mailBodyPayload = {
            paymentId: payment.payment_id,
            amount: payment.amount,
            currency: payment.currency,
            senderName: payment.sender_name,
            receiverName: payment.receiver_name,
            status: payment.status,
            createdAt: payment.created_at,
            notes: payment.notes,
        };

        const body = prepareMail(mail_role, mailBodyPayload);

        // send mail via nodemailer
        const mailOptions = {
            from: process.env.SMTP_FROM_EMAIL,
            to: recipent_email,
            subject: subject,
            text: body.text, // fallback text version of the email
            html: body.html
        };

        const info = await mailServer.mailer.sendMail(mailOptions);

        mailLogger.info({
            message: 'Mail sent successfully',
            payment_id,
            recipent_email,
            messageId: info.messageId
        });

        mailStatus = "success"; // update status to success

        return {
            success: true,
            retryable: false,
            mailRole: mail_role,
            messageId: info.messageId
        };

    } catch (error) {
        mailLogger.error({
            message: 'Error occurred while processing mail',
            payment_id,
            recipent_email,
            error: error instanceof Error ? error.message : String(error)
        });

        mailStatus = "failed"; // update status to retry

        return {
            success: false,
            retryable: true,
            error: error instanceof Error ? error.message : String(error),
        };
    } finally {
        const endTime = Date.now();
        const duration = endTime - startTime;
        mailLogger.info({
            message: 'Mail processing duration',
            payment_id,
            recipent_email,
            duration_ms: duration
        });

        mailsDuration.observe({ mail_role, mail_status: mailStatus }, duration / 1000);
    }
}