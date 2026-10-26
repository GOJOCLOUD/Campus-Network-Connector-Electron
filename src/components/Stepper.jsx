import React, { useState, Children, useRef, useLayoutEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';

export default function Stepper({
  children,
  initialStep = 1,
  onStepChange = () => {},
  onFinalStepCompleted = () => {},
  stepCircleContainerClassName = '',
  stepContainerClassName = '',
  contentClassName = '',
  footerClassName = '',
  backButtonProps = {},
  nextButtonProps = {},
  backButtonText = 'Back',
  nextButtonText = 'Continue',
  disableStepIndicators = false,
  nextDisabled = false,
  /**
   * **内容替换槽位**(2026-10-26)。
   *
   * 传了就用它**替换当前步骤的内容区**,并把底部那排「上一步/下一步」藏起来
   * —— 替换内容自己带按钮(「返回」/「我同意」…)。
   *
   * 为什么要有这个槽位:「权限指引」和「用户协议」以前是 `fixed inset-0
   * bg-black` 的黑底遮罩浮层,用户口径是「不要单独写一个黑底界面,很丑」。
   * 改成**组件内呈现**后,它们不再另起一层,而是**占用步骤内容区那一块**,
   * 跟别的步骤长得一样,看完点「返回」就回到原来那一屏。
   *
   * `contentOverrideKey` 用来在**换内容**时给动画一个不同的 key ——
   * 不给的话 React 会以为还是同一页,切换就没有滑动过渡。
   *
   * ## 替换内容必须**自带左右缩进**(2026-10-26)
   *
   * 普通步骤的左右缩进来自 `<Step>` 的 `px-8`;
   * 但替换内容走的是 `SlideTransition` —— `position:absolute; left:0; right:0`。
   * 绝对定位的包含块是**最近的定位祖先的 padding box**,
   * 于是它从**卡片内容左缘**就开始铺,本层 `StepContentWrapper` 上的 `px-8`
   * 被整个跳过 ⇒ 替换内容天生贴边(实测标题文字离卡片左边只剩 1px)。
   *
   * 所以**凡是放进这个槽位的内容,都得自己带左右缩进**
   * (见 `components/DocPanel.jsx`:header / body / footer 各自 `px-8`)。
   *
   * ⚠️ 别改成「在这里把替换内容包一层 `px-8`」:
   * 那样正文滚动容器自己就没有右边距,浮在右缘的 overlay 滚动条
   * 会**压住行尾的字**。
   */
  contentOverride = null,
  contentOverrideKey = '',
  /**
   * 最后一步**不显示**「Complete」按钮。
   * 用途:当**最后一步就是主操作界面**时 —— 再点一次「完成」会把整个面板收起,
   * 那一屏消失就没法操作了,所以那边把这个按钮去掉。
   *
   * (2026-10-24:Windows 线补上「键盘输入」这一步之后,最后一步不再是主操作界面
   *  ⇒ 两边都传 false,和 macOS 一致。)
   */
  hideCompleteButton = false,
  renderStepIndicator,
  /** 渲染在卡片右上角的内容(关闭按钮)。放在卡片**里面**,否则会落在面板外的空白处 */
  corner = null,
  ...rest
}) {
  const [currentStep, setCurrentStep] = useState(initialStep);
  const [direction, setDirection] = useState(0);
  const stepsArray = Children.toArray(children);
  const totalSteps = stepsArray.length;
  const isCompleted = currentStep > totalSteps;
  const isLastStep = currentStep === totalSteps;
  // 有内容替换时:当前步骤的内容**不渲染**,底部的上一步/下一步也不显示
  // (替换内容自己带按钮)。
  const hasOverride = contentOverride !== null && contentOverride !== undefined;

  const updateStep = (newStep) => {
    setCurrentStep(newStep);
    if (newStep > totalSteps) {
      onFinalStepCompleted();
    } else {
      onStepChange(newStep);
    }
  };

  const handleBack = () => {
    if (currentStep > 1) {
      setDirection(-1);
      updateStep(currentStep - 1);
    }
  };

  const handleNext = () => {
    if (!isLastStep) {
      setDirection(1);
      updateStep(currentStep + 1);
    }
  };

  const handleComplete = () => {
    setDirection(1);
    updateStep(totalSteps + 1);
  };

  return (
    <div
      className="flex min-h-0 flex-1 flex-col items-stretch"
      {...rest}
    >
      <div
        className={`relative mx-auto w-full rounded-4xl shadow-md ${stepCircleContainerClassName}`}
        style={{ border: '1px solid #ddd', backgroundColor: '#fff' }}
      >
        {corner ? (
          <div className="app-nodrag absolute top-3 right-3 z-20">{corner}</div>
        ) : null}
        <div className={`${stepContainerClassName} app-drag flex w-full items-center p-8`}>
          {stepsArray.map((_, index) => {
            const stepNumber = index + 1;
            const isNotLastStep = index < totalSteps - 1;
            return (
              <React.Fragment key={stepNumber}>
                {renderStepIndicator ? (
                  renderStepIndicator({
                    step: stepNumber,
                    currentStep,
                    onStepClick: clicked => {
                      setDirection(clicked > currentStep ? 1 : -1);
                      updateStep(clicked);
                    }
                  })
                ) : (
                  <StepIndicator
                    step={stepNumber}
                    disableStepIndicators={disableStepIndicators}
                    currentStep={currentStep}
                    onClickStep={clicked => {
                      setDirection(clicked > currentStep ? 1 : -1);
                      updateStep(clicked);
                    }}
                  />
                )}
                {isNotLastStep && <StepConnector isComplete={currentStep > stepNumber} />}
              </React.Fragment>
            );
          })}
        </div>

        <StepContentWrapper
          isCompleted={isCompleted}
          currentStep={currentStep}
          direction={hasOverride ? 1 : direction}
          contentKey={hasOverride ? `override:${contentOverrideKey}` : String(currentStep)}
          scrollable={!hasOverride}
          className={`app-nodrag space-y-2 px-8 text-gray-900 ${contentClassName}`}
        >
          {hasOverride ? contentOverride : stepsArray[currentStep - 1]}
        </StepContentWrapper>

        {!isCompleted && !hasOverride && (
          <div className={`app-nodrag px-8 pb-8 ${footerClassName}`}>
            <div className={`mt-10 flex ${currentStep !== 1 ? 'justify-between' : 'justify-end'}`}>
              {currentStep !== 1 && (
                <button
                  onClick={handleBack}
                  className={`duration-350 rounded px-2 py-1 transition ${
                    currentStep === 1
                      ? 'pointer-events-none opacity-50 text-gray-400'
                      : 'text-gray-600 hover:text-gray-900'
                  }`}
                  {...backButtonProps}
                >
                  {backButtonText}
                </button>
              )}
              {!(hideCompleteButton && isLastStep) && (
                <button
                  onClick={nextDisabled ? undefined : (isLastStep ? handleComplete : handleNext)}
                  disabled={nextDisabled}
                  className={`duration-350 flex items-center justify-center rounded-full py-1.5 px-3.5 font-medium tracking-tight text-white transition ${
                    nextDisabled
                      ? 'bg-gray-300 cursor-not-allowed'
                      : 'bg-green-500 hover:bg-green-600 active:bg-green-700'
                  }`}
                  {...nextButtonProps}
                >
                  {isLastStep ? 'Complete' : nextButtonText}
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function StepContentWrapper({
  isCompleted,
  direction,
  contentKey,
  /**
   * 内容区**自己能不能滚**。
   *
   * `true`(默认)＝普通步骤:内容区自己滚,超出部分在区域内滚。
   *
   * `false`＝**有内容替换时**(「权限指引」/「用户协议」):
   * 外层**不滚**,滚动交给替换内容自己的正文区
   * (见 `components/DocPanel.jsx`)。
   *
   * 为什么必须这样(2026-10-26 用户口径:「我怀疑连接的地方也一样」):
   * 替换内容自己已经是一个「标题栏固定 / 正文可滚 / 操作栏固定」的三段式,
   * 外层再滚一次就是**两条滚动条** —— 滚外层时正文不动(内容被卡在一屏里),
   * 滚内层时标题栏和按钮又跟着跑。两条都不对劲。
   * 所以有替换内容时,**整个面板只有正文一个地方能滚**。
   *
   * 另外 `maxHeight` 在这一档要去掉:替换内容的高度由它自己封顶
   * (`DocPanel` 的 `max-h-[460px]`),外层再压一道 `65vh` 会把
   * 底部那排按钮(「我同意」)切掉一截。
   */
  scrollable = true,
  children,
  className = ''
}) {
  const [parentHeight, setParentHeight] = useState(0);

  return (
    <motion.div
      // **横向不许滚**(`overflow-x: hidden`)。
      //
      // 为什么必须写死:overflowY 是 auto 时,按 CSS 规范另一个轴的 visible
      // 会被**算成 auto** —— 也就是横向其实也能滚。切页时正在退场的那一页
      // 会往右滑(`x: '50%'`),横向就溢出了,内容区**底下**于是冒出一条
      // 横向滚动条,滚块跟着画面一起「滑动」——用户说的「下面那条滑条」
      // 就是它(不是顶上步骤圈之间的那条紫色进度线)。
      //
      // 改成 hidden 之后:横向那条滚动条没了,画面「直接划过去」的动画
      // **一点没变** —— 溢出到右边的那部分本来就在可视区外(scrollLeft
      // 一直是 0),看不见,只是多出一条能把它滑出来的滚动条。
      style={{
        position: 'relative',
        overflowX: 'hidden',
        overflowY: scrollable ? 'auto' : 'hidden',
        maxHeight: scrollable ? '65vh' : 'none',
      }}
      animate={{ height: isCompleted ? 0 : parentHeight }}
      transition={{ type: 'spring', duration: 0.4 }}
      className={className}
    >
      <AnimatePresence initial={false} mode="sync" custom={direction}>
        {!isCompleted && (
          <SlideTransition key={contentKey} direction={direction} onHeightReady={h => setParentHeight(h)}>
            {children}
          </SlideTransition>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

function SlideTransition({ children, direction, onHeightReady }) {
  const containerRef = useRef(null);

  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const report = () => onHeightReady(el.offsetHeight);
    report();
    const ro = new ResizeObserver(report);
    ro.observe(el);
    return () => ro.disconnect();
  }, [children, onHeightReady]);

  return (
    <motion.div
      ref={containerRef}
      custom={direction}
      variants={stepVariants}
      initial="enter"
      animate="center"
      exit="exit"
      transition={{ duration: 0.4 }}
      // `left:0; right:0` 撑的是**定位祖先的 padding box** ——
      // 所以这一层(`StepContentWrapper`)上的 `px-8` 对**替换内容无效**,
      // 替换内容会从卡片内容左缘就贴边开始。
      // 替换内容必须**自带左右缩进**(见 `components/DocPanel.jsx`)。
      style={{ position: 'absolute', left: 0, right: 0, top: 0 }}
    >
      {children}
    </motion.div>
  );
}

const stepVariants = {
  enter: (dir) => ({
    x: dir >= 0 ? '-100%' : '100%',
    opacity: 0
  }),
  center: {
    x: '0%',
    opacity: 1
  },
  exit: (dir) => ({
    x: dir >= 0 ? '50%' : '-50%',
    opacity: 0
  })
};

export function Step({ children }) {
  return <div className="px-8">{children}</div>;
}

function StepIndicator({ step, currentStep, onClickStep, disableStepIndicators = false }) {
  const status = currentStep === step ? 'active' : currentStep < step ? 'inactive' : 'complete';

  const handleClick = () => {
    if (step !== currentStep && !disableStepIndicators) {
      onClickStep(step);
    }
  };

  return (
    <motion.div
      onClick={handleClick}
      className="app-nodrag relative cursor-pointer outline-none focus:outline-none"
      animate={status}
      initial={false}
    >
      <motion.div
        variants={{
          inactive: { scale: 1, backgroundColor: '#e5e7eb', color: '#6b7280' },
          active: { scale: 1, backgroundColor: '#5227FF', color: '#5227FF' },
          complete: { scale: 1, backgroundColor: '#5227FF', color: '#3b82f6' }
        }}
        transition={{ duration: 0.3 }}
        className="flex h-8 w-8 items-center justify-center rounded-full font-semibold"
      >
        {status === 'complete' ? (
          <CheckIcon className="h-4 w-4 text-black" />
        ) : status === 'active' ? (
          <div className="h-3 w-3 rounded-full bg-[#060010]" />
        ) : (
          <span className="text-sm">{step}</span>
        )}
      </motion.div>
    </motion.div>
  );
}

function StepConnector({ isComplete }) {
  const lineVariants = {
    incomplete: { width: 0, backgroundColor: 'transparent' },
    complete: { width: '100%', backgroundColor: '#5227FF' }
  };

  return (
    <div className="relative mx-2 h-0.5 flex-1 overflow-hidden rounded bg-gray-300">
      <motion.div
        className="absolute left-0 top-0 h-full"
        variants={lineVariants}
        initial={false}
        animate={isComplete ? 'complete' : 'incomplete'}
        transition={{ duration: 0.4 }}
      />
    </div>
  );
}

function CheckIcon(props) {
  return (
    <svg {...props} fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
      <motion.path
        initial={{ pathLength: 0 }}
        animate={{ pathLength: 1 }}
        transition={{
          delay: 0.1,
          type: 'tween',
          ease: 'easeOut',
          duration: 0.3
        }}
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M5 13l4 4L19 7"
      />
    </svg>
  );
}