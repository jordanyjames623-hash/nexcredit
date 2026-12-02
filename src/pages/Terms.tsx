import { Link } from 'react-router-dom'
import { BrandMark } from '@/components/layout/BrandMark'

// Texto aprobado en borrador v1.0 (2 de diciembre de 2026), con los datos confirmados
// por JC: correo jordanyjames623@gmail.com, Basic RD$600/mes, Pro RD$1,500/mes.
// Pendiente: razón social y RNC del operador, y qué incluye cada plan.
export function Terms() {
  return (
    <div className="flex min-h-screen justify-center auth-bg px-4 py-10">
      <div className="w-full max-w-2xl">
        <div className="mb-6"><BrandMark size={44} /></div>
        <h1 className="t-h2 mb-1 text-on-navy">Términos de servicio — NEXCREDIT (Capitalia)</h1>
        <p className="mb-8 text-sm text-on-navy/60">Última actualización: 2 de diciembre de 2026.</p>

        <div className="glass-panel glass-strong space-y-6 p-6 text-sm text-content">
          <section>
            <h2 className="mb-2 text-base font-semibold">1. Quiénes somos</h2>
            <p>NEXCREDIT, visible en la aplicación como <strong>Capitalia</strong>, es una aplicación web (PWA) para prestamistas informales en la República Dominicana: registro de clientes, préstamos, cobros, caja y reportes. La operan Jordany Castaños Genao, en San Francisco de Macorís, República Dominicana.</p>
            <p className="mt-2">Al crear una cuenta o usar la aplicación, aceptas estos términos. Si no estás de acuerdo, no uses el servicio.</p>
          </section>

          <section>
            <h2 className="mb-2 text-base font-semibold">2. Qué hace el servicio</h2>
            <p>Capitalia te permite, como negocio prestamista:</p>
            <ul className="mt-2 list-disc space-y-1 pl-5">
              <li>Registrar clientes y sus préstamos, con cuotas, intereses y mora.</li>
              <li>Registrar cobros, gastos y sesiones de caja.</li>
              <li>Organizar rutas de cobro y ruteos.</li>
              <li>Ver reportes de cartera, actividad y comisiones.</li>
              <li>Dar a tus clientes acceso a un portal donde consultan sus préstamos con su cédula y su PIN.</li>
            </ul>
            <p className="mt-2">El servicio está en <strong>beta cerrada</strong>: puede cambiar, y algunas funciones pueden fallar o estar incompletas. Te avisaremos de los cambios importantes dentro de la aplicación.</p>
          </section>

          <section>
            <h2 className="mb-2 text-base font-semibold">3. Tu cuenta</h2>
            <ul className="list-disc space-y-1 pl-5">
              <li>Al registrarte creas un negocio y quedas como su propietario. Eres responsable de tu cuenta, de tu contraseña y de todo lo que se haga con ella.</li>
              <li>Puedes crear cuentas de colaboradores (gerentes, cobradores, contables) con los permisos que tú decidas. Lo que hagan tus colaboradores dentro de tu negocio es tu responsabilidad frente a tus clientes.</li>
              <li>Debes darnos datos verdaderos y mantenerlos actualizados. Una cuenta por negocio; no compartas tu contraseña.</li>
              <li>Si activaste la verificación en dos pasos, te la pediremos para entrar y para acciones sensibles.</li>
            </ul>
          </section>

          <section>
            <h2 className="mb-2 text-base font-semibold">4. Planes y pago</h2>
            <p>Los planes son dos:</p>
            <ul className="mt-2 list-disc space-y-1 pl-5">
              <li><strong>Basic: RD$600 al mes.</strong></li>
              <li><strong>Pro: RD$1,500 al mes.</strong></li>
            </ul>
            <p className="mt-2">El cobro es manual por ahora: el plan se activa y se renueva según lo acordado contigo. Si un pago no se acredita, el acceso a las funciones de pago del plan puede suspenderse hasta regularizarlo.</p>
            <p className="mt-2">Puedes cancelar tu plan cuando quieras; el acceso sigue hasta el fin del período pagado. No hay devoluciones por períodos ya usados, salvo que la ley disponga otra cosa.</p>
          </section>

          <section>
            <h2 className="mb-2 text-base font-semibold">5. Uso aceptable</h2>
            <p>Te comprometes a:</p>
            <ul className="mt-2 list-disc space-y-1 pl-5">
              <li>Usar Capitalia solo para tu negocio de préstamos, conforme a las leyes dominicanas.</li>
              <li>No usarla para actividades ilegales, fraude, lavado de activos o para hostigar o engañar a nadie.</li>
              <li>No intentar romper su seguridad, acceder a negocios ajenos ni copiar, revender o redistribuir el servicio.</li>
              <li>No subir datos que no tengas derecho a tratar (ver la sección 6).</li>
            </ul>
            <p className="mt-2">Si incumples estos términos, podemos suspender o cerrar tu cuenta, con aviso cuando sea posible.</p>
          </section>

          <section>
            <h2 className="mb-2 text-base font-semibold">6. Los datos de tus clientes (prestatarios)</h2>
            <p>Tú decides qué datos de tus clientes registras (nombre, cédula, teléfono, dirección, préstamos y pagos). Sobre esos datos:</p>
            <ul className="mt-2 list-disc space-y-1 pl-5">
              <li><strong>Tú eres el responsable de esos datos.</strong> Debes contar con una base legal para tratarlos (por ejemplo, el consentimiento de tu cliente o la ejecución del préstamo) y responder a tus clientes cuando ejerzan sus derechos sobre ellos.</li>
              <li><strong>NEXCREDIT solo los trata por tu cuenta</strong>, para prestarte el servicio: guardarlos, mostrarlos y generar tus reportes. No los vende ni los usa para fines propios.</li>
              <li>Tus clientes pueden entrar al portal con su cédula y su PIN para ver sus préstamos. Tú controlas ese acceso desde la ficha del cliente.</li>
            </ul>
          </section>

          <section>
            <h2 className="mb-2 text-base font-semibold">7. Disponibilidad y responsabilidad</h2>
            <ul className="list-disc space-y-1 pl-5">
              <li>Trabajamos para que el servicio esté disponible, pero no garantizamos que nunca falle: puede haber mantenimiento, errores o interrupciones.</li>
              <li>El servicio se ofrece &quot;tal cual&quot;. No nos hacemos responsables por decisiones de préstamo, cobro o precios que tomes con la información que muestra la aplicación, ni por pérdidas derivadas de un mal uso de tu cuenta o de tus colaboradores.</li>
              <li>En todo caso, nuestra responsabilidad total frente a ti no superará lo que pagaste por el servicio en los últimos 12 meses.</li>
            </ul>
          </section>

          <section>
            <h2 className="mb-2 text-base font-semibold">8. Propiedad intelectual</h2>
            <p>La aplicación, su diseño, su marca y su código son de NEXCREDIT. Puedes usar el servicio, pero no copiarlo, modificarlo ni usar la marca fuera de lo necesario para identificarlo. Tus datos siguen siendo tuyos.</p>
          </section>

          <section>
            <h2 className="mb-2 text-base font-semibold">9. Tus datos y la terminación</h2>
            <ul className="list-disc space-y-1 pl-5">
              <li>Puedes exportar el respaldo completo de tu negocio desde la configuración, mientras tu cuenta esté activa.</li>
              <li>Si cierras tu cuenta, puedes pedir la eliminación de tus datos escribiendo al correo de contacto. Los eliminaremos en un plazo razonable, salvo los que debamos conservar por obligación legal o para resolver disputas.</li>
              <li>Si suspendemos tu cuenta por incumplimiento, te avisaremos y te daremos un plazo para exportar tus datos cuando sea posible.</li>
            </ul>
          </section>

          <section>
            <h2 className="mb-2 text-base font-semibold">10. Cambios a estos términos</h2>
            <p>Podemos actualizar estos términos. Los cambios importantes se avisarán en la aplicación y entrarán en vigor desde su publicación. Si sigues usando el servicio después de un cambio, aceptas la versión nueva.</p>
          </section>

          <section>
            <h2 className="mb-2 text-base font-semibold">11. Ley aplicable y contacto</h2>
            <p>Estos términos se rigen por las leyes de la República Dominicana. Cualquier disputa se resolverá ante los tribunales competentes de la República Dominicana.</p>
            <p className="mt-2">Contacto: jordanyjames623@gmail.com</p>
          </section>
        </div>

        <p className="mt-6 text-center text-sm text-on-navy/60">
          <Link to="/entrar" className="font-semibold text-on-navy underline-offset-4 hover:underline">Volver a la pantalla de entrada</Link>
        </p>
      </div>
    </div>
  )
}
