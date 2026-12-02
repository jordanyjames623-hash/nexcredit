import { Link } from 'react-router-dom'
import { BrandMark } from '@/components/layout/BrandMark'

// Texto aprobado en borrador v1.0 (2 de diciembre de 2026), con el correo confirmado
// por JC: jordanyjames623@gmail.com. Pendiente: razón social y RNC del responsable.
export function Privacy() {
  return (
    <div className="flex min-h-screen justify-center auth-bg px-4 py-10">
      <div className="w-full max-w-2xl">
        <div className="mb-6"><BrandMark size={44} /></div>
        <h1 className="t-h2 mb-1 text-on-navy">Política de privacidad — NEXCREDIT (Capitalia)</h1>
        <p className="mb-8 text-sm text-on-navy/60">Última actualización: 2 de diciembre de 2026.</p>

        <div className="glass-panel glass-strong space-y-6 p-6 text-sm text-content">
          <section>
            <h2 className="mb-2 text-base font-semibold">1. Quién es responsable de tus datos</h2>
            <p>El responsable es <strong>NEXCREDIT (Capitalia)</strong>, operado por Jordany Castaños Genao, San Francisco de Macorís, República Dominicana. Contacto: jordanyjames623@gmail.com</p>
          </section>

          <section>
            <h2 className="mb-2 text-base font-semibold">2. Qué datos recogemos</h2>
            <h3 className="mb-1 mt-3 font-semibold">2.1 Datos de tu cuenta y tu negocio</h3>
            <ul className="list-disc space-y-1 pl-5">
              <li>Tu nombre, el nombre de tu negocio, tu correo y tu contraseña (guardada cifrada, nunca en texto plano).</li>
              <li>Los datos de tus colaboradores (nombre, correo, permisos) que tú registres.</li>
              <li>Los datos de tu suscripción y tu plan.</li>
            </ul>
            <h3 className="mb-1 mt-3 font-semibold">2.2 Datos que tú registras de tus clientes</h3>
            <ul className="list-disc space-y-1 pl-5">
              <li>Nombre, cédula, teléfono, dirección, ubicación (si la capturas) y los datos de sus préstamos, cuotas y pagos.</li>
              <li>Sobre estos datos <strong>tú eres el responsable</strong> (ver la sección 3): NEXCREDIT solo los guarda y los procesa por tu cuenta para darte el servicio.</li>
            </ul>
            <h3 className="mb-1 mt-3 font-semibold">2.3 Datos de uso y seguridad</h3>
            <ul className="list-disc space-y-1 pl-5">
              <li>Registro de actividad: qué acciones se hicieron, cuándo, desde qué dispositivo y desde qué dirección IP.</li>
              <li>Datos del dispositivo para notificaciones push (si las activas).</li>
              <li>Datos técnicos necesarios para que la aplicación funcione (por ejemplo, lo guardado en tu propio teléfono por la PWA).</li>
            </ul>
          </section>

          <section>
            <h2 className="mb-2 text-base font-semibold">3. Para qué usamos los datos</h2>
            <ul className="list-disc space-y-1 pl-5">
              <li>Para prestarte el servicio: guardar tus clientes, préstamos, cobros, caja y reportes, y mostrarte tu información.</li>
              <li>Para la seguridad de tu cuenta: inicio de sesión, verificación en dos pasos, detección de accesos sospechosos y auditoría de acciones sensibles.</li>
              <li>Para avisarte (notificaciones de cobros y vencimientos, si las activas).</li>
              <li>Para métricas agregadas del negocio (préstamos nuevos, cobros y montos del día), que se comparten con Nextex, producto del mismo operador, solo con fines estadísticos. No se comparten datos personales de tus clientes con fines publicitarios.</li>
              <li>Para cumplir obligaciones legales.</li>
            </ul>
            <p className="mt-2">La base legal es tu consentimiento al aceptar estos términos y la política, y la ejecución del servicio que contratas (Ley 172-13).</p>
          </section>

          <section>
            <h2 className="mb-2 text-base font-semibold">4. Con quién se comparten</h2>
            <ul className="list-disc space-y-1 pl-5">
              <li><strong>No vendemos tus datos ni los de tus clientes.</strong></li>
              <li>Los datos se guardan y se procesan con estos proveedores, solo para prestar el servicio:
                <ul className="mt-1 list-disc space-y-1 pl-5">
                  <li><strong>Supabase</strong> (base de datos y autenticación).</li>
                  <li><strong>Vercel</strong> (alojamiento de la aplicación).</li>
                </ul>
              </li>
              <li>No los compartimos con terceros para fines distintos, salvo que la ley lo exija o que tú nos lo pidas por escrito.</li>
            </ul>
          </section>

          <section>
            <h2 className="mb-2 text-base font-semibold">5. Transferencias internacionales</h2>
            <p>Los servidores de nuestros proveedores están fuera de la República Dominicana (Estados Unidos). Al usar el servicio aceptas esa transferencia, necesaria para alojar la aplicación y la base de datos.</p>
          </section>

          <section>
            <h2 className="mb-2 text-base font-semibold">6. Cuánto tiempo los guardamos</h2>
            <ul className="list-disc space-y-1 pl-5">
              <li>Mientras tu cuenta esté activa. Si la cierras, eliminaremos tus datos en un plazo razonable tras tu solicitud, salvo los que debamos conservar por obligación legal, para resolver disputas o por seguridad.</li>
              <li>Los datos que tú registres de tus clientes se eliminan cuando tú los eliminas o cuando se cierra el negocio, según lo anterior.</li>
              <li>Los respaldos se eliminan con su propio ciclo de rotación.</li>
            </ul>
          </section>

          <section>
            <h2 className="mb-2 text-base font-semibold">7. Tus derechos (ARCO)</h2>
            <p>Conforme a la Ley 172-13, puedes ejercer tus derechos de <strong>Acceso, Rectificación, Cancelación y Oposición</strong> sobre tus datos personales, así como revocar tu consentimiento:</p>
            <ul className="mt-2 list-disc space-y-1 pl-5">
              <li>Escríbenos a jordanyjames623@gmail.com indicando tu nombre, tu negocio y qué pides.</li>
              <li>Responderemos en un plazo razonable. Para proteger tu cuenta, podemos pedirte que confirmes tu identidad.</li>
            </ul>
            <p className="mt-2">Si eres cliente (prestatario) de un negocio que usa Capitalia y quieres ejercer tus derechos sobre tus datos, debes dirigirte primero a ese negocio, que es el responsable de tus datos. NEXCREDIT solo los trata por su cuenta.</p>
          </section>

          <section>
            <h2 className="mb-2 text-base font-semibold">8. Seguridad</h2>
            <ul className="list-disc space-y-1 pl-5">
              <li>Las contraseñas se guardan cifradas; el acceso a la cuenta puede protegerse con verificación en dos pasos.</li>
              <li>Las conexiones van cifradas y el acceso a los datos está limitado por negocio: un negocio no ve los datos de otro.</li>
              <li>Las acciones sensibles (cambios de contraseña, cierres de caja, reseteos) quedan en el historial de actividad.</li>
              <li>Ningún sistema es infalible: si detectas un acceso no autorizado, avísanos de inmediato al correo de contacto.</li>
            </ul>
          </section>

          <section>
            <h2 className="mb-2 text-base font-semibold">9. Menores de edad</h2>
            <p>El servicio está dirigido a negocios y a personas adultas. No registres datos de menores de edad. Si detectamos que se registraron datos de un menor sin base legal, los eliminaremos.</p>
          </section>

          <section>
            <h2 className="mb-2 text-base font-semibold">10. Cookies y datos en tu dispositivo</h2>
            <p>La aplicación es una PWA: guarda datos en tu propio teléfono o computadora (sesión, preferencias y caché) para funcionar, incluso sin conexión. Puedes borrarlos desde tu navegador o desinstalando la aplicación. No usamos cookies publicitarias.</p>
          </section>

          <section>
            <h2 className="mb-2 text-base font-semibold">11. Cambios a esta política</h2>
            <p>Podemos actualizarla. Los cambios importantes se avisarán en la aplicación y entrarán en vigor desde su publicación. Si sigues usando el servicio después de un cambio, aceptas la versión nueva.</p>
          </section>
        </div>

        <p className="mt-6 text-center text-sm text-on-navy/60">
          <Link to="/entrar" className="font-semibold text-on-navy underline-offset-4 hover:underline">Volver a la pantalla de entrada</Link>
        </p>
      </div>
    </div>
  )
}
